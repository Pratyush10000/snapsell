import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { Conversation, Message } from '../src/chat/chatModels.js'
import { makeTestApp, ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
async function signUp(app, name, email) {
  const res = await request(app).post('/api/auth/signup').send({ name, email, password: 'long-password', isAdult: true })
  return { token: res.body.token, userId: res.body.user.id }
}
async function people(app) {
  return { seller: await signUp(app, 'Sam', 'sam@x.co'), buyer: await signUp(app, 'Ravi', 'ravi@x.co'), stranger: await signUp(app, 'Zoe', 'zoe@x.co') }
}
let n = 0
async function addListing(sellerId, { deleted = false } = {}) {
  n += 1
  const analysis = await PhotoAnalysis.create({ seller: sellerId, fingerprint: fp(5000 + n), status: 'done', triedAt: new Date(), photo: { publicId: `fake/${n}`, version: 1 } })
  return Listing.create({ ...ANSWER, seller: sellerId, analysis: analysis._id, aiSuggestion: { answer: null, provider: 'fake', blankFields: [], changedFields: [] }, deletedAt: deleted ? new Date() : null })
}
const start = (app, token, listingId) => request(app).post('/api/conversations').set(auth(token)).send({ listingId })
const header = (app, token, id) => request(app).get(`/api/conversations/${id}`).set(auth(token))

describe('starting a chat', () => {
  it('starts a chat about a listing and gives the same one again', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app); const listing = await addListing(seller.userId)
    const a = await start(t.app, buyer.token, listing.id); const b = await start(t.app, buyer.token, listing.id)
    expect(a.status).toBe(200); expect(a.body).toEqual({ id: expect.any(String) }); expect(b.body.id).toBe(a.body.id)
    expect(await Conversation.countDocuments()).toBe(1)
    const c = await Conversation.findById(a.body.id).lean()
    expect(String(c.buyer)).toBe(buyer.userId); expect(String(c.seller)).toBe(seller.userId)
    expect(c).toMatchObject({ lastMessageAt: null, lastMessageText: '', buyerUnread: 0, sellerUnread: 0 })
  })
  it('two taps at once give one conversation', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app); const listing = await addListing(seller.userId)
    const [a, b] = await Promise.all([start(t.app, buyer.token, listing.id), start(t.app, buyer.token, listing.id)])
    expect(a.status).toBe(200); expect(b.status).toBe(200); expect(b.body.id).toBe(a.body.id)
    expect(await Conversation.countDocuments()).toBe(1)
  })
  it('refuses your own listing, and missing or deleted listings', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app); const listing = await addListing(seller.userId)
    expect(await start(t.app, seller.token, listing.id)).toMatchObject({ status: 400, body: { error: "You can't chat about your own listing." } })
    const gone = await addListing(seller.userId, { deleted: true })
    for (const id of [gone.id, '0'.repeat(24), 'not-an-id', undefined]) {
      expect(await start(t.app, buyer.token, id)).toMatchObject({ status: 404, body: { error: 'Listing not found.' } })
    }
    expect(await Conversation.countDocuments()).toBe(0)
  })
  it('needs a login', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app); const listing = await addListing(seller.userId)
    const { body: { id } } = await start(t.app, buyer.token, listing.id)
    expect((await request(t.app).post('/api/conversations').send({ listingId: listing.id })).status).toBe(401)
    expect((await request(t.app).get(`/api/conversations/${id}`)).status).toBe(401)
  })
  it('shows the conversation header to each side and hides it from everyone else', async () => {
    const t = makeTestApp(); const { seller, buyer, stranger } = await people(t.app); const listing = await addListing(seller.userId)
    const { body: { id } } = await start(t.app, buyer.token, listing.id)
    const about = { id: listing.id, title: ANSWER.title, available: true }
    expect((await header(t.app, buyer.token, id)).body).toEqual({ id, listing: about, otherName: 'Sam', role: 'buyer' })
    expect((await header(t.app, seller.token, id)).body).toEqual({ id, listing: about, otherName: 'Ravi', role: 'seller' })
    for (const other of [id, 'not-an-id', '0'.repeat(24)]) {
      expect(await header(t.app, stranger.token, other)).toMatchObject({ status: 404, body: { error: 'Conversation not found.' } })
    }
  })
  it('says when the listing is no longer available', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app); const listing = await addListing(seller.userId)
    const { body: { id } } = await start(t.app, buyer.token, listing.id)
    await Listing.updateOne({ _id: listing._id }, { deletedAt: new Date() })
    expect((await header(t.app, buyer.token, id)).body.listing.available).toBe(false)
  })
  it('lets the listing page tell whose listing it is', async () => {
    const t = makeTestApp(); const { seller } = await people(t.app); const listing = await addListing(seller.userId)
    expect((await request(t.app).get(`/api/listings/${listing.id}`)).body.sellerId).toBe(seller.userId)
  })
  it('limits starting chats to 20 per 10 minutes', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app); const listing = await addListing(seller.userId)
    for (let i = 0; i < 20; i++) expect((await start(t.app, buyer.token, listing.id)).status).toBe(200)
    expect(await start(t.app, buyer.token, listing.id)).toMatchObject({ status: 429, body: { error: 'Too many tries. Please wait a few minutes.' } })
  })
})
