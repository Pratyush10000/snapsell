import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import { User } from '../src/auth/userModel.js'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { Conversation, Message } from '../src/chat/chatModels.js'
import { createFakeStorage } from '../src/storage/fakeStorage.js'
import { removeOldGuests, runGuestCleanup } from '../src/auth/removeOldGuests.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
const readPhoto = (app, token, n) => request(app).post('/api/photos/read').set(auth(token)).field('fingerprint', fp(n)).attach('photo', JPEG, 'p.jpg')
const post = (app, token, body) => request(app).post('/api/listings').set(auth(token)).send(body)
const startChat = (app, token, listingId) => request(app).post('/api/conversations').set(auth(token)).send({ listingId })
const say = (app, token, id, text) => request(app).post(`/api/conversations/${id}/messages`).set(auth(token)).send({ text })
const answers = () => [{ kind: 'answer', raw: ANSWER }, { kind: 'answer', raw: ANSWER }]
const makeGuest = async (app) => (await request(app).post('/api/auth/demo').send({})).body
const hoursLater = (h) => () => Date.now() + h * 3600_000

async function guestWithPhoto(t) {
  const guest = await makeGuest(t.app)
  const { body: r } = await readPhoto(t.app, guest.token, 7)
  const listing = await post(t.app, guest.token, { analysisId: r.analysisId, ...ANSWER })
  return { guest, listingId: listing.body.id }
}

describe('removing old guests', () => {
  it('removes an old guest and everything they made, and nothing else', async () => {
    const t = makeTestApp({ geminiResults: answers() })
    const seller = await signUpSeller(t.app); const sellerId = seller.userId
    const { body: sr } = await readPhoto(t.app, seller.token, 1)
    const sellerListing = await post(t.app, seller.token, { analysisId: sr.analysisId, ...ANSWER })
    const { guest, listingId } = await guestWithPhoto(t); const guestId = guest.user.id
    const guestPhotoId = (await PhotoAnalysis.findOne({ seller: guestId }).lean()).photo.publicId
    const c1 = await startChat(t.app, guest.token, sellerListing.body.id)
    await say(t.app, guest.token, c1.body.id, 'Is it free?')
    const buyer = await signUpSeller(t.app, 'buyer@example.com')
    const c2 = await startChat(t.app, buyer.token, listingId)
    await say(t.app, buyer.token, c2.body.id, 'Hello')
    expect(await Conversation.countDocuments()).toBe(2); expect(await Message.countDocuments()).toBe(2)
    t.logs.length = 0
    const removed = await removeOldGuests({ now: hoursLater(25), storage: t.storage, log: (l) => t.logs.push(l) })
    expect(removed).toBe(1); expect(t.logs).toContain('{"event":"guests_removed","count":1}')
    expect(await User.findById(guestId)).toBeNull(); expect(await PhotoAnalysis.countDocuments({ seller: guestId })).toBe(0)
    expect(await Listing.countDocuments({ seller: guestId })).toBe(0); expect(t.storage.removed).toContain(guestPhotoId)
    expect(await Conversation.countDocuments()).toBe(0); expect(await Message.countDocuments()).toBe(0)
    expect(await Listing.countDocuments({ seller: sellerId })).toBe(1); expect(await User.countDocuments()).toBe(2)
  })
  it('keeps guests younger than 24 hours', async () => {
    const t = makeTestApp(); const logs = []; const log = (l) => logs.push(l)
    await makeGuest(t.app)
    expect(await removeOldGuests({ now: hoursLater(23), storage: t.storage, log })).toBe(0)
    expect(await User.countDocuments({ isGuest: true })).toBe(1); expect(logs).toEqual([])
  })
  it('logs a failed photo removal and carries on', async () => {
    const t = makeTestApp({ geminiResults: answers() }); const logs = []; const log = (l) => logs.push(l)
    await guestWithPhoto(t)
    t.storage.remove = async () => { throw new Error('down') }
    expect(await removeOldGuests({ now: hoursLater(25), storage: t.storage, log })).toBe(1)
    expect(logs).toContain('{"event":"guest_photo_remove_failed"}'); expect(await User.countDocuments({ isGuest: true })).toBe(0)
  })
  it('never stops on an error, and says so', async () => {
    const logs = []
    await runGuestCleanup({ now: () => { throw new Error('boom') }, storage: createFakeStorage(), log: (l) => logs.push(l) })
    expect(logs).toEqual(['{"event":"guest_cleanup_failed"}'])
  })
})
