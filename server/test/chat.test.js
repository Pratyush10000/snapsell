import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest'
import mongoose from 'mongoose'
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

const send = (app, token, id, text) => request(app).post(`/api/conversations/${id}/messages`).set(auth(token)).send({ text })
const list = (app, token) => request(app).get('/api/conversations').set(auth(token))
const unread = (app, token) => request(app).get('/api/conversations/unread').set(auth(token))
const read = (app, token, id) => request(app).post(`/api/conversations/${id}/read`).set(auth(token)).send({})
const page = (app, token, id, before) => request(app).get(`/api/conversations/${id}/messages`).query(before ? { before } : {}).set(auth(token))
async function chat(t) {
  const who = await people(t.app); const listing = await addListing(who.seller.userId)
  const { body: { id } } = await start(t.app, who.buyer.token, listing.id)
  return { ...who, listing, id }
}

describe('messages', () => {
  it('sends a message, saves it, and tells both people', async () => {
    const t = makeTestApp(); const { seller, buyer, id } = await chat(t)
    const res = await send(t.app, buyer.token, id, '  Is it still available?  ')
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ message: { id: expect.any(String), text: 'Is it still available?', mine: true, createdAt: new Date(t.clock.now()).toISOString(), warnings: [] } })
    const c = await Conversation.findById(id).lean()
    expect(c).toMatchObject({ lastMessageText: 'Is it still available?', sellerUnread: 1, buyerUnread: 0, lastMessageAt: new Date(t.clock.now()) })
    expect(t.hub.sent).toEqual([
      { userId: buyer.userId, event: 'message:new', data: { conversationId: id, message: res.body.message } },
      { userId: seller.userId, event: 'message:new', data: { conversationId: id, message: { ...res.body.message, mine: false, warnings: [] } } },
      { userId: seller.userId, event: 'unread', data: { count: 1 } },
    ])
    expect(t.logs).toContain('{"event":"chat_message"}'); expect(t.logs.join('\n')).not.toContain('still available')
  })
  it('shows warnings to the receiver only, and the advance warning to buyers only', async () => {
    const t = makeTestApp(); const { seller, buyer, id } = await chat(t)
    const res = await send(t.app, seller.token, id, 'Pay 500 advance first and WhatsApp me')
    expect(res.body.message.warnings).toEqual([])
    const [mineLive, theirsLive] = t.hub.sent.filter((s) => s.event === 'message:new')
    expect(mineLive.data.message.warnings).toEqual([]); expect(theirsLive.data.message.warnings).toEqual(['pay_first', 'off_app'])
    expect((await page(t.app, buyer.token, id)).body.messages[0].warnings).toEqual(['pay_first', 'off_app'])
    expect((await page(t.app, seller.token, id)).body.messages[0].warnings).toEqual([])
    expect(t.logs.join('\n')).not.toMatch(/pay_first|advance/)
  })
  it('does not show the advance warning to a seller', async () => {
    const t = makeTestApp(); const { seller, buyer, id } = await chat(t)
    const res = await send(t.app, buyer.token, id, 'Pay 500 advance first and WhatsApp me')
    expect(res.body.message.warnings).toEqual([])
    const [mineLive, theirsLive] = t.hub.sent.filter((s) => s.event === 'message:new')
    expect(mineLive.data.message.warnings).toEqual([]); expect(theirsLive.data.message.warnings).toEqual(['off_app'])
    expect((await page(t.app, seller.token, id)).body.messages[0].warnings).toEqual(['off_app'])
    expect((await page(t.app, buyer.token, id)).body.messages[0].warnings).toEqual([])
  })
  it('checks the message text', async () => {
    const t = makeTestApp(); const { buyer, id } = await chat(t)
    for (const text of ['', '   ', 'x'.repeat(1001), 42, undefined]) {
      expect(await send(t.app, buyer.token, id, text)).toMatchObject({ status: 400, body: { error: 'Please write a message (up to 1000 characters).' } })
    }
    expect((await send(t.app, buyer.token, id, 'x'.repeat(1000))).status).toBe(201)
    expect(await Message.countDocuments()).toBe(1)
    expect((await Conversation.findById(id).lean()).lastMessageText).toBe('x'.repeat(100))
  })
  it('lists my conversations, newest first, only those with messages, from my side', async () => {
    const t = makeTestApp(); const { seller, buyer, stranger } = await people(t.app)
    const [l1, l2, l3] = [await addListing(seller.userId), await addListing(seller.userId), await addListing(seller.userId)]
    const c1 = (await start(t.app, buyer.token, l1.id)).body.id; const c2 = (await start(t.app, buyer.token, l2.id)).body.id
    await start(t.app, buyer.token, l3.id)
    await send(t.app, buyer.token, c1, 'First'); t.clock.advance(1000); await send(t.app, seller.token, c2, 'Hello from the seller')
    const mine = (await list(t.app, buyer.token)).body.conversations
    expect(mine.map((c) => c.id)).toEqual([c2, c1])
    expect(mine[0]).toEqual({ id: c2, listing: { id: l2.id, title: ANSWER.title }, otherName: 'Sam', lastMessageText: 'Hello from the seller', lastMessageAt: new Date(t.clock.now()).toISOString(), unread: 1 })
    expect(mine[1].unread).toBe(0)
    expect((await list(t.app, seller.token)).body.conversations.map((c) => [c.id, c.otherName, c.unread])).toEqual([[c2, 'Ravi', 0], [c1, 'Ravi', 1]])
    expect((await list(t.app, stranger.token)).body).toEqual({ conversations: [] })
  })
  it('counts unread messages and clears them when read', async () => {
    const t = makeTestApp(); const { seller, buyer } = await people(t.app)
    const c1 = (await start(t.app, buyer.token, (await addListing(seller.userId)).id)).body.id
    const c2 = (await start(t.app, buyer.token, (await addListing(seller.userId)).id)).body.id
    await send(t.app, buyer.token, c1, 'One'); await send(t.app, buyer.token, c1, 'Two'); await send(t.app, buyer.token, c2, 'Three')
    expect((await unread(t.app, seller.token)).body).toEqual({ count: 3 })
    t.hub.sent.length = 0
    expect((await read(t.app, seller.token, c1)).body).toEqual({ count: 1 })
    expect(t.hub.sent).toEqual([{ userId: seller.userId, event: 'unread', data: { count: 1 } }])
    expect((await unread(t.app, seller.token)).body).toEqual({ count: 1 }); expect((await unread(t.app, buyer.token)).body).toEqual({ count: 0 })
  })
  it('pages through messages, oldest first within a page', async () => {
    const t = makeTestApp(); const { seller, buyer, id } = await chat(t)
    for (let i = 1; i <= 35; i++) await Message.create({ conversation: id, sender: buyer.userId, text: `m${i}` })
    const p1 = (await page(t.app, seller.token, id)).body
    expect(p1.messages.map((m) => m.text)).toEqual(Array.from({ length: 30 }, (_, i) => `m${i + 6}`)); expect(p1.hasMore).toBe(true)
    expect(p1.messages.every((m) => m.mine === false)).toBe(true)
    const p2 = (await page(t.app, seller.token, id, p1.messages[0].id)).body
    expect(p2.messages.map((m) => m.text)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']); expect(p2.hasMore).toBe(false)
    expect((await page(t.app, buyer.token, id)).body.messages[0].mine).toBe(true)
  })
  it('keeps conversations private', async () => {
    const t = makeTestApp(); const { stranger, id } = await chat(t)
    const notFound = { status: 404, body: { error: 'Conversation not found.' } }
    expect(await page(t.app, stranger.token, id)).toMatchObject(notFound)
    expect(await send(t.app, stranger.token, id, 'hi')).toMatchObject(notFound)
    expect(await read(t.app, stranger.token, id)).toMatchObject(notFound)
    expect(await send(t.app, stranger.token, 'not-an-id', 'hi')).toMatchObject(notFound)
    expect(await Message.countDocuments()).toBe(0)
  })
  it('limits sending to 30 messages a minute', async () => {
    const t = makeTestApp(); const { buyer, id } = await chat(t)
    for (let i = 0; i < 30; i++) expect((await send(t.app, buyer.token, id, `m${i}`)).status).toBe(201)
    expect(await send(t.app, buyer.token, id, 'one more')).toMatchObject({ status: 429, body: { error: 'Too many tries. Please wait a few minutes.' } })
  })
  it('skips a conversation whose listing is gone, and its header says not found', async () => {
    const t = makeTestApp(); const { seller, buyer, id } = await chat(t)
    await send(t.app, buyer.token, id, 'Hello')
    const orphan = await Conversation.create({ listing: new mongoose.Types.ObjectId(), buyer: buyer.userId, seller: seller.userId, lastMessageAt: new Date(), lastMessageText: 'x' })
    const res = await list(t.app, buyer.token)
    expect(res.status).toBe(200); expect(res.body.conversations.map((c) => c.id)).toEqual([id])
    expect(await header(t.app, buyer.token, orphan.id)).toMatchObject({ status: 404, body: { error: 'Conversation not found.' } })
  })
  it('still answers 201 when the live news cannot be sent', async () => {
    const t = makeTestApp(); const { seller, buyer, id } = await chat(t)
    const spy = vi.spyOn(Conversation, 'aggregate').mockRejectedValueOnce(new Error('boom'))
    try {
      const res = await send(t.app, buyer.token, id, 'Hello')
      expect(res.status).toBe(201)
      expect(await Message.countDocuments()).toBe(1)
      expect(t.logs).toContain('{"event":"chat_push_failed"}')
      expect(t.hub.sent).toEqual([
        { userId: buyer.userId, event: 'message:new', data: { conversationId: id, message: res.body.message } },
        { userId: seller.userId, event: 'message:new', data: { conversationId: id, message: { ...res.body.message, mine: false } } },
      ])
    } finally { spy.mockRestore() }
  })
})
it('never puts message text in a validation error', () => {
  const err = new Message({ conversation: new mongoose.Types.ObjectId(), sender: new mongoose.Types.ObjectId(), text: 'secret '.repeat(200) }).validateSync()
  expect(err.message).toContain('Message is too long.'); expect(err.message).not.toContain('secret')
})
