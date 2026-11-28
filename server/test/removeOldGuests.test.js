import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import { User } from '../src/auth/userModel.js'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { Conversation, Message } from '../src/chat/chatModels.js'
import { checkLimits } from '../src/photos/limits.js'
import { createFakeStorage } from '../src/storage/fakeStorage.js'
import { removeOldGuests, runGuestCleanup } from '../src/auth/removeOldGuests.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, ITEMS_ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
afterEach(() => { vi.restoreAllMocks() })
const HOUR = 3600_000
const auth = (token) => ({ Authorization: `Bearer ${token}` })
const readPhoto = (app, token, n) => request(app).post('/api/photos/read').set(auth(token)).field('fingerprint', fp(n)).attach('photo', JPEG, 'p.jpg')
const post = (app, token, body) => request(app).post('/api/listings').set(auth(token)).send(body)
const startChat = (app, token, listingId) => request(app).post('/api/conversations').set(auth(token)).send({ listingId })
const say = (app, token, id, text) => request(app).post(`/api/conversations/${id}/messages`).set(auth(token)).send({ text })
const answer = (raw = ANSWER) => ({ kind: 'answer', raw })
const makeGuest = async (app) => (await request(app).post('/api/auth/demo').send({})).body
const at = (time) => () => time
const quiet = () => {}
const setCreatedAt = (id, date) => User.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: date } })

async function guestWithPhoto(t, n = 7) {
  const guest = await makeGuest(t.app)
  const { body: r } = await readPhoto(t.app, guest.token, n)
  const listing = await post(t.app, guest.token, { analysisId: r.analysisId, ...ANSWER })
  return { guest, guestId: guest.user.id, listingId: listing.body.id }
}

async function guestStory() {
  const t = makeTestApp({ geminiResults: [answer(), answer({ ...ANSWER, searchWords: ['desk'] })] })
  const seller = await signUpSeller(t.app)
  const { body: sr } = await readPhoto(t.app, seller.token, 1)
  const sellerListing = await post(t.app, seller.token, { analysisId: sr.analysisId, ...ANSWER })
  const { guest, guestId, listingId } = await guestWithPhoto(t)
  const c1 = await startChat(t.app, guest.token, sellerListing.body.id)
  await say(t.app, guest.token, c1.body.id, 'Is it free?')
  const buyer = await signUpSeller(t.app, 'buyer@example.com')
  const c2 = await startChat(t.app, buyer.token, listingId)
  await say(t.app, buyer.token, c2.body.id, 'Hello')
  expect(await Conversation.countDocuments()).toBe(2); expect(await Message.countDocuments()).toBe(2)
  return { t, sellerId: seller.userId, guestId }
}

describe('removing old guests', () => {
  it('clears an old guest after 24 hours but keeps the counts the daily limits add up', async () => {
    const { t, sellerId, guestId } = await guestStory()
    const sellerRecord = await PhotoAnalysis.findOne({ seller: sellerId }).lean()
    const guestRecord = await PhotoAnalysis.findOne({ seller: guestId }).lean()
    expect(guestRecord).toMatchObject({ tries: 1, searchWords: ['desk'], answer: { title: ANSWER.title } })
    await PhotoAnalysis.updateOne({ _id: guestRecord._id }, { $set: { cleanups: 1, lastCleanedAt: guestRecord.triedAt } })
    const logs = []; const time = Date.now() + 25 * HOUR
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: (l) => logs.push(l) })).toBe(1)
    expect(logs).toEqual(['{"event":"guests_removed","count":1}'])
    expect(t.storage.removed).toEqual([guestRecord.photo.publicId])
    expect((await PhotoAnalysis.findById(sellerRecord._id).lean()).photo).toEqual(sellerRecord.photo)
    expect(await Listing.countDocuments({ seller: guestId })).toBe(0)
    expect(await Conversation.countDocuments()).toBe(0); expect(await Message.countDocuments()).toBe(0)
    const kept = await PhotoAnalysis.find({ seller: guestId }).lean()
    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({ photo: null, answer: null, items: [], searchWords: [], tries: 1, triedAt: guestRecord.triedAt, cleanups: 1, lastCleanedAt: guestRecord.triedAt })
    expect((await User.findById(guestId).lean()).guestClearedAt).toEqual(new Date(time))
    expect(await User.countDocuments({ isGuest: false })).toBe(2); expect(await Listing.countDocuments({ seller: sellerId })).toBe(1)
  })
  it('deletes a cleared guest and their photo records after 48 hours', async () => {
    const { t, sellerId, guestId } = await guestStory()
    expect(await removeOldGuests({ now: at(Date.now() + 25 * HOUR), storage: t.storage, log: quiet })).toBe(1)
    expect(await removeOldGuests({ now: at(Date.now() + 47 * HOUR), storage: t.storage, log: quiet })).toBe(0)
    expect(await User.findById(guestId)).not.toBeNull(); expect(await PhotoAnalysis.countDocuments({ seller: guestId })).toBe(1)
    const logs = []
    expect(await removeOldGuests({ now: at(Date.now() + 49 * HOUR), storage: t.storage, log: (l) => logs.push(l) })).toBe(0)
    expect(logs).toEqual([])
    expect(await User.findById(guestId)).toBeNull(); expect(await PhotoAnalysis.countDocuments({ seller: guestId })).toBe(0)
    expect(await User.countDocuments()).toBe(2); expect(await PhotoAnalysis.countDocuments({ seller: sellerId })).toBe(1)
    expect(await Listing.countDocuments({ seller: sellerId })).toBe(1)
  })
  it('leaves a guest untouched when a photo removal fails, and clears it on the next run', async () => {
    const { t, guestId } = await guestStory()
    const record = await PhotoAnalysis.findOne({ seller: guestId }).lean()
    const remove = t.storage.remove
    t.storage.remove = async () => { throw new Error('down') }
    const logs = []; const time = Date.now() + 25 * HOUR
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: (l) => logs.push(l) })).toBe(0)
    expect(logs).toEqual(['{"event":"guest_photo_remove_failed"}'])
    expect(await PhotoAnalysis.findById(record._id).lean()).toEqual(record)
    expect(await Listing.countDocuments({ seller: guestId })).toBe(1)
    expect(await Conversation.countDocuments()).toBe(2); expect(await Message.countDocuments()).toBe(2)
    expect((await User.findById(guestId).lean()).guestClearedAt).toBeNull()
    t.storage.remove = remove
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: quiet })).toBe(1)
    expect(t.storage.removed).toEqual([record.photo.publicId])
    expect((await User.findById(guestId).lean()).guestClearedAt).toEqual(new Date(time))
    expect(await Listing.countDocuments({ seller: guestId })).toBe(0); expect(await Conversation.countDocuments()).toBe(0)
  })
  it('clears only guests made more than 24 hours and 5 minutes ago', async () => {
    const t = makeTestApp({ geminiResults: [answer(ITEMS_ANSWER), answer()] })
    const old = await makeGuest(t.app); const young = await makeGuest(t.app)
    await readPhoto(t.app, old.token, 1).field('mode', 'many'); await readPhoto(t.app, young.token, 2)
    const oldRecord = await PhotoAnalysis.findOne({ seller: old.user.id }).lean()
    const youngRecord = await PhotoAnalysis.findOne({ seller: young.user.id }).lean()
    expect(oldRecord.items).toHaveLength(2)
    await setCreatedAt(old.user.id, new Date(Date.now() - 2 * 60_000))
    const time = Date.now() + (24 * 60 + 4) * 60_000
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: quiet })).toBe(1)
    expect((await User.findById(old.user.id).lean()).guestClearedAt).toEqual(new Date(time))
    expect(await PhotoAnalysis.findById(oldRecord._id).lean()).toMatchObject({ photo: null, items: [], tries: 1 })
    expect((await User.findById(young.user.id).lean()).guestClearedAt).toBeNull()
    expect(await PhotoAnalysis.findById(youngRecord._id).lean()).toEqual(youngRecord)
    expect(t.storage.removed).toEqual([oldRecord.photo.publicId])
  })
  it("still counts a cleared guest's photo read toward the daily limit", async () => {
    const t = makeTestApp({ geminiResults: [answer()] })
    const guest = await makeGuest(t.app)
    const time = Date.now() + 25 * HOUR; const triedAt = time - HOUR
    t.clock.time = triedAt
    await readPhoto(t.app, guest.token, 7)
    expect(await PhotoAnalysis.findOne({ seller: guest.user.id }).lean()).toMatchObject({ tries: 1, triedAt: new Date(triedAt) })
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: quiet })).toBe(1)
    const other = await signUpSeller(t.app)
    const check = await checkLimits({ sellerId: other.userId, now: triedAt + 23 * HOUR, sellerDailyPhotos: 10, appDailyPhotos: 1 })
    expect(check).toEqual({ ok: false, reason: 'app' })
  })
  it('carries on with the other guests when one of them fails', async () => {
    const t = makeTestApp({ geminiResults: [answer(), answer()] })
    await guestWithPhoto(t, 7); await guestWithPhoto(t, 8)
    vi.spyOn(Listing, 'deleteMany').mockRejectedValueOnce(new Error('db down'))
    const logs = []; const time = Date.now() + 25 * HOUR
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: (l) => logs.push(l) })).toBe(1)
    expect(logs).toEqual(['{"event":"guest_cleanup_failed"}', '{"event":"guests_removed","count":1}'])
    const stuck = await User.findOne({ isGuest: true, guestClearedAt: null }).lean()
    const cleared = await User.findOne({ isGuest: true, guestClearedAt: new Date(time) }).lean()
    expect(stuck).not.toBeNull(); expect(cleared).not.toBeNull()
    expect(await Listing.countDocuments({ seller: stuck._id })).toBe(1); expect(await Listing.countDocuments({ seller: cleared._id })).toBe(0)
    vi.restoreAllMocks()
    expect(await removeOldGuests({ now: at(time), storage: t.storage, log: quiet })).toBe(1)
    expect(await User.countDocuments({ isGuest: true, guestClearedAt: null })).toBe(0)
    expect(await Listing.countDocuments()).toBe(0); expect(t.storage.removed).toHaveLength(2)
  })
  it('never stops on an error, and says so', async () => {
    const logs = []
    await runGuestCleanup({ now: () => { throw new Error('boom') }, storage: createFakeStorage(), log: (l) => logs.push(l) })
    expect(logs).toEqual(['{"event":"guest_cleanup_failed"}'])
  })
})
