import { it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import { User } from '../src/auth/userModel.js'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { Conversation, Message } from '../src/chat/chatModels.js'
import { DEMO_REPLIES, DEMO_REPLY_DELAY_MS } from '../src/chat/demoSeller.js'
import { SAMPLES_EMAIL } from '../src/seed/seedSamples.js'
import { makeTestApp, ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
let n = 0
async function listingBy(sellerId) {
  n += 1
  const analysis = await PhotoAnalysis.create({ seller: sellerId, fingerprint: fp(7000 + n), status: 'done', triedAt: new Date(), photo: { publicId: `fake/${n}`, version: 1 } })
  return Listing.create({ ...ANSWER, seller: sellerId, analysis: analysis._id, aiSuggestion: { answer: null, provider: null, blankFields: [], changedFields: [] } })
}
async function setUp({ demo = true } = {}) {
  const t = makeTestApp()
  const seller = demo
    ? await User.create({ name: 'SnapSell Samples', email: SAMPLES_EMAIL, passwordHash: 'x', isAdult: true })
    : await User.create({ name: 'Sam', email: 'sam@x.co', passwordHash: 'x', isAdult: true })
  const signup = await request(t.app).post('/api/auth/signup').send({ name: 'Ravi', email: 'ravi@x.co', password: 'long-password', isAdult: true })
  const buyer = { token: signup.body.token, id: signup.body.user.id }
  const listing = await listingBy(seller._id)
  const chat = await request(t.app).post('/api/conversations').set(auth(buyer.token)).send({ listingId: listing.id })
  const say = (text) => request(t.app).post(`/api/conversations/${chat.body.id}/messages`).set(auth(buyer.token)).send({ text })
  const runNext = () => t.scheduled.shift().fn()
  const fromSeller = () => Message.find({ conversation: chat.body.id, sender: seller._id }).sort({ _id: 1 }).lean()
  return { t, seller, buyer, listing, chatId: chat.body.id, say, runNext, fromSeller }
}

it('answers a message about a sample listing, live and once', async () => {
  const { t, buyer, chatId, say, runNext, fromSeller } = await setUp()
  const sent = await say('Is it still available?')
  expect(sent.status).toBe(201)
  expect(t.scheduled).toHaveLength(1); expect(t.scheduled[0].ms).toBe(DEMO_REPLY_DELAY_MS)
  expect(await fromSeller()).toHaveLength(0)
  await runNext()
  expect((await fromSeller()).map((m) => m.text)).toEqual([DEMO_REPLIES[0]])
  const pushed = t.hub.sent.filter((e) => e.userId === buyer.id && e.event === 'message:new' && e.data.message.text === DEMO_REPLIES[0])
  expect(pushed).toHaveLength(1); expect(pushed[0].data).toMatchObject({ conversationId: chatId, message: { mine: false } })
  expect(t.hub.sent.some((e) => e.userId === buyer.id && e.event === 'unread' && e.data.count === 1)).toBe(true)
  expect((await Conversation.findById(chatId).lean())).toMatchObject({ buyerUnread: 1, lastMessageText: DEMO_REPLIES[0].slice(0, 100) })
})

it('shows the scam warning to the buyer on the second reply', async () => {
  const { t, buyer, chatId, say, runNext } = await setUp()
  await say('Hi'); await runNext()
  await say('Can I pick it up on Sunday?'); await runNext()
  const { body } = await request(t.app).get(`/api/conversations/${chatId}/messages`).set(auth(buyer.token))
  const last = body.messages.at(-1)
  expect(last.text).toBe(DEMO_REPLIES[1]); expect(last.mine).toBe(false); expect(last.warnings).toContain('pay_first')
  const pushed = t.hub.sent.find((e) => e.userId === buyer.id && e.event === 'message:new' && e.data.message.text === DEMO_REPLIES[1])
  expect(pushed.data.message.warnings).toContain('pay_first')
})

it('stops after the last scripted reply', async () => {
  const { t, say, runNext, fromSeller } = await setUp()
  for (let i = 0; i < DEMO_REPLIES.length; i += 1) { await say('Message ' + i); await runNext() }
  expect((await fromSeller()).map((m) => m.text)).toEqual(DEMO_REPLIES)
  expect((await say('Anyone there?')).status).toBe(201)
  expect(t.scheduled).toHaveLength(0)
})

it('waits for one reply when the buyer sends two messages quickly', async () => {
  const { t, say, runNext, fromSeller } = await setUp()
  await Promise.all([say('Hello'), say('Is it still available?')])
  expect(t.scheduled).toHaveLength(1)
  await runNext()
  expect(await fromSeller()).toHaveLength(1)
  await say('Thanks'); expect(t.scheduled).toHaveLength(1); await runNext()
  expect((await fromSeller()).map((m) => m.text)).toEqual(DEMO_REPLIES.slice(0, 2))
})

it('never answers for any other seller', async () => {
  const { t, say, fromSeller } = await setUp({ demo: false })
  expect((await say('Hello')).status).toBe(201)
  expect(t.scheduled).toHaveLength(0); expect(await fromSeller()).toHaveLength(0)
})

it('skips the reply when the conversation was removed meanwhile', async () => {
  const { t, chatId, say, runNext } = await setUp()
  await say('Hello')
  await Conversation.deleteOne({ _id: chatId }); await Message.deleteMany({ conversation: chatId })
  await runNext()
  expect(await Message.countDocuments({ conversation: chatId })).toBe(0)
  expect(t.logs).not.toContain('{"event":"demo_reply_failed"}')
})

it('logs a failed reply and tries again on the next message', async () => {
  const { t, say, runNext, fromSeller } = await setUp()
  await say('Hello')
  const create = vi.spyOn(Message, 'create').mockRejectedValueOnce(new Error('database down'))
  await runNext()
  create.mockRestore()
  expect(t.logs).toContain('{"event":"demo_reply_failed"}')
  expect(await fromSeller()).toHaveLength(0)
  await say('Hello again'); expect(t.scheduled).toHaveLength(1); await runNext()
  expect((await fromSeller()).map((m) => m.text)).toEqual([DEMO_REPLIES[0]])
})

it('stays quiet about a sample listing that was deleted, before or during the wait', async () => {
  const { t, listing, say, runNext, fromSeller } = await setUp()
  await say('Hello')
  await Listing.updateOne({ _id: listing._id }, { $set: { deletedAt: new Date() } })
  await runNext()
  expect(await fromSeller()).toHaveLength(0)
  expect((await say('Is it still there?')).status).toBe(201)
  expect(t.scheduled).toHaveLength(0)
})

it('sends the next reply in order even if a reply runs twice, as with two servers', async () => {
  const { t, say, fromSeller } = await setUp()
  await say('Hello')
  const { fn } = t.scheduled.shift()
  await fn(); await fn()
  expect((await fromSeller()).map((m) => m.text)).toEqual(DEMO_REPLIES.slice(0, 2))
})
