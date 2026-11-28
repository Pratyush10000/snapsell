import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis, fillMissingModes } from '../src/photos/photoAnalysisModel.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, ITEMS, ITEMS_ANSWER, BOTTLE, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const read = (app, token, { fingerprint = fp(1), file = JPEG, xff } = {}) => {
  const r = request(app).post('/api/photos/read').set('Authorization', `Bearer ${token}`)
  if (xff) r.set('X-Forwarded-For', xff)
  return r.field('fingerprint', fingerprint).attach('photo', file, 'photo.jpg')
}

describe('POST /api/photos/read', () => {
  it('reads a new photo with Gemini and returns the filled form', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }] }); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ fields: ANSWER, blankFields: [], provider: 'gemini', message: null, analysisId: expect.any(String) })
    expect(res.body.photo.thumbUrl).toContain('t_snapsell_thumb'); expect(t.storage.uploads).toHaveLength(1)
    const line = JSON.parse(t.logs[0])
    expect(line).toMatchObject({ event: 'photo_read', result: 'form', provider: 'gemini' })
    expect(t.logs[0]).not.toContain('127.0.0.1'); expect(t.logs[0]).not.toContain('::1')
  })
  it('reuses the saved answer for the same photo without calling the AI or uploading again', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const a = await read(t.app, token); const b = await read(t.app, token)
    expect(b.body.analysisId).toBe(a.body.analysisId); expect(t.gemini.calls).toBe(1); expect(t.storage.uploads).toHaveLength(1)
    expect(JSON.parse(t.logs[0])).toMatchObject({ event: 'photo_read', cached: false })
    expect(JSON.parse(t.logs[1])).toMatchObject({ event: 'photo_read', cached: true })
  })
  it('logs an AI error with only the AI name and status', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'error', status: 403 }], groqResults: [{ kind: 'answer', raw: ANSWER }] })
    const { token } = await signUpSeller(t.app)
    expect((await read(t.app, token)).body.provider).toBe('groq')
    expect(t.logs[0]).toBe('{"event":"ai_error","ai":"gemini","status":403}')
    expect(JSON.parse(t.logs[1])).toMatchObject({ event: 'photo_read', provider: 'groq', cached: false })
  })
  it("logs a failed upload with Cloudinary's error code", async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    t.storage.failNextUpload(); await read(t.app, token)
    expect(t.logs[0]).toBe('{"event":"upload_failed","status":null}')
    t.storage.upload = async () => { throw { message: 'Invalid api_key', http_code: 401 } }
    await read(t.app, token, { fingerprint: fp(2) })
    expect(t.logs).toContain('{"event":"upload_failed","status":401}')
  })
  it('two identical uploads at once make one AI call', async () => {
    let release; const slow = new Promise((r) => { release = () => r({ kind: 'answer', raw: ANSWER }) })
    const t = makeTestApp({ geminiResults: [slow] }); const { token } = await signUpSeller(t.app)
    const first = read(t.app, token).then((r) => r)
    await vi.waitFor(() => expect(t.gemini.calls).toBe(1))
    const second = await read(t.app, token); release()
    expect(second.status).toBe(409); expect(second.body).toEqual({ error: 'This photo is still being read.' })
    expect((await first).status).toBe(200); expect(t.gemini.calls).toBe(1); expect(t.storage.uploads).toHaveLength(1)
  })
  it('retries a read stuck for more than 2 minutes', async () => {
    const t = makeTestApp(); const { token, userId } = await signUpSeller(t.app)
    await PhotoAnalysis.create({ seller: userId, fingerprint: fp(1), status: 'reading', triedAt: new Date(t.clock.now() - 3 * 60_000), photo: { publicId: 'fake/9', version: 1 } })
    const res = await read(t.app, token)
    expect(res.status).toBe(200); expect(t.gemini.calls).toBe(1); expect(t.storage.uploads).toHaveLength(0)
  })
  it('refuses a photo Gemini blocks, deletes it and never asks Groq', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'blocked' }] }); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token)
    expect(res.status).toBe(422); expect(res.body).toEqual({ error: "This photo can't be used." })
    expect(t.storage.removed).toEqual(['fake/1']); expect(t.groq.calls).toBe(0)
    expect(t.logs).toContain('{"event":"ai_blocked","ai":"gemini"}')
    expect(await PhotoAnalysis.findOne()).toMatchObject({ status: 'refused', photo: null })
    expect((await read(t.app, token)).status).toBe(422); expect(t.gemini.calls).toBe(1)
  })
  it('keeps a refusal even when deleting the photo fails', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'blocked' }] }); const { token } = await signUpSeller(t.app)
    t.storage.remove = async () => { throw new Error('Cloudinary down') }
    const first = await read(t.app, token)
    expect(first.status).toBe(422); expect(first.body).toEqual({ error: "This photo can't be used." })
    expect(await PhotoAnalysis.findOne()).toMatchObject({ status: 'refused' })
    t.clock.advance(3 * 60_000)
    expect((await read(t.app, token)).status).toBe(422); expect(t.gemini.calls).toBe(1)
    expect(t.logs.some((l) => JSON.parse(l).event === 'photo_remove_failed')).toBe(true)
  })
  it('lets the seller fill in by hand when both AIs fail, and retries next time', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'error', status: 500 }], groqResults: [{ kind: 'error', status: 500 }] })
    const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ provider: null, message: "We couldn't read this photo. Please fill in the details yourself.",
      blankFields: ['title', 'description', 'category', 'condition', 'price'], fields: { title: '', price: null } })
    await read(t.app, token); expect(t.gemini.calls).toBe(2); expect(t.storage.uploads).toHaveLength(1)
  })
  it('blanks only the invalid fields', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, category: 'Gadgets' } }] }); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token)
    expect(res.body.blankFields).toEqual(['category']); expect(res.body.fields.category).toBe(''); expect(t.groq.calls).toBe(0)
  })
  it('stops at the seller limit before uploading', async () => {
    const t = makeTestApp({ config: { SELLER_DAILY_PHOTOS: '1' } }); const { token } = await signUpSeller(t.app)
    await read(t.app, token, { fingerprint: fp(1) })
    const res = await read(t.app, token, { fingerprint: fp(2) })
    expect(res.status).toBe(429); expect(res.body).toEqual({ error: "You've reached today's limit for new photos." })
    expect(t.storage.uploads).toHaveLength(1); expect(t.gemini.calls).toBe(1)
  })
  it('counts each retry of a failed photo toward the limits, so the AI calls stop', async () => {
    const fail = { kind: 'error', status: 500 }
    const t = makeTestApp({ config: { SELLER_DAILY_PHOTOS: '2' }, geminiResults: [fail, fail, fail], groqResults: [fail, fail, fail] })
    const { token } = await signUpSeller(t.app)
    const byHand = "We couldn't read this photo. Please fill in the details yourself."
    const first = await read(t.app, token); expect(first.status).toBe(200); expect(first.body.message).toBe(byHand)
    const second = await read(t.app, token); expect(second.status).toBe(200); expect(second.body.message).toBe(byHand)
    const third = await read(t.app, token)
    expect(third.status).toBe(429); expect(third.body).toEqual({ error: "You've reached today's limit for new photos." })
    expect(t.gemini.calls).toBe(2); expect(t.groq.calls).toBe(2)
  })
  it('sends visitors outside the Gemini list to Groq only', async () => {
    const t = makeTestApp({ countries: { '81.2.69.160': 'GB' } }); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token, { xff: '81.2.69.160, 172.70.0.1, 10.10.0.1' })
    expect(res.body.provider).toBe('groq'); expect(t.gemini.calls).toBe(0)
  })
  it('a faked left-most X-Forwarded-For entry does not change the country', async () => {
    const t = makeTestApp({ countries: { '49.36.0.1': 'IN', '81.2.69.160': 'GB' } }); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token, { xff: '49.36.0.1, 81.2.69.160, 172.70.0.1, 10.10.0.1' })
    expect(res.body.provider).toBe('groq')
  })
  it('reads the country from the visitor three hops back, not from the hosting proxies', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }], countries: { '49.36.0.1': 'IN', '172.70.0.1': 'GB', '10.10.0.1': 'GB' } })
    const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token, { xff: '49.36.0.1, 172.70.0.1, 10.10.0.1' })
    expect(res.body.provider).toBe('gemini')
  })
  it('marks the record failed when the upload fails, and uploads again next time', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); t.storage.failNextUpload()
    const res = await read(t.app, token)
    expect(res.status).toBe(502); expect(await PhotoAnalysis.findOne()).toMatchObject({ status: 'failed', photo: null })
    expect((await read(t.app, token)).status).toBe(200)
  })
  it('rejects extra text fields in the upload', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token).field('other', 'x')
    expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'Please upload a photo.' })
  })
  it('checks the upload', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    expect((await read(t.app, token, { file: Buffer.from([0x89, 0x50, 0x4e, 0x47]) })).body).toEqual({ error: 'Please upload a photo.' })
    expect((await read(t.app, token, { fingerprint: 'xyz' })).status).toBe(400)
    expect((await read(t.app, token, { file: Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]) })).status).toBe(413)
    expect((await request(t.app).post('/api/photos/read')).status).toBe(401)
  })
  it('re-upload resets cleanedAt but keeps cleanups', async () => {
    const t = makeTestApp(); const { token, userId } = await signUpSeller(t.app)
    await PhotoAnalysis.create({ seller: userId, fingerprint: fp(1), status: 'done', triedAt: new Date(t.clock.now()),
      photo: null, answer: ANSWER, provider: 'gemini', cleanedAt: new Date(t.clock.now()), cleanups: 1, lastCleanedAt: new Date(t.clock.now()) })
    expect((await read(t.app, token)).status).toBe(200)
    expect(await PhotoAnalysis.findOne()).toMatchObject({ cleanedAt: null, cleanups: 1, lastCleanedAt: expect.any(Date) })
  })
  it('saves the AI search words on the record but never sends them to the seller', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, searchWords: ['Desk', 'writing table'] } }] })
    const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token)
    expect(res.body.fields).toEqual(ANSWER); expect(res.body.blankFields).toEqual([]); expect(res.body).not.toHaveProperty('searchWords')
    const rec = await PhotoAnalysis.findOne()
    expect([...rec.searchWords]).toEqual(['desk', 'writing table']); expect(rec.answer.toObject()).toEqual(ANSWER)
  })
  it('saves no search words when the AI fails', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'error', status: 500 }], groqResults: [{ kind: 'error', status: 500 }] })
    const { token } = await signUpSeller(t.app)
    await read(t.app, token)
    expect([...(await PhotoAnalysis.findOne()).searchWords]).toEqual([])
  })
})

const readMany = (app, token, options) => read(app, token, options).field('mode', 'many')
const FAKE = 'https://fake.cloudinary.test'
const closeUp = (crop, n = 1) => ({ thumbUrl: `${FAKE}/s--fake--/${crop}/t_snapsell_thumb/v1/fake/${n}`, fullUrl: `${FAKE}/s--fake--/${crop}/t_snapsell_full/v1/fake/${n}` })
const NONE = 'We couldn\'t find separate items in this photo. Try "One item" instead.'
const MANY_FAILED = "We couldn't read this photo. Please try again later, or sell your items one at a time."
const suggestion = { answer: null, provider: 'gemini', blankFields: [], changedFields: [] }

describe('POST /api/photos/read with several items', () => {
  it('reads every item with one AI call and returns a card for each', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    const res = await readMany(t.app, token)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ analysisId: expect.any(String), mode: 'many', provider: 'gemini', message: null,
      photo: { thumbUrl: `${FAKE}/t_snapsell_thumb/v1/fake/1`, fullUrl: `${FAKE}/t_snapsell_full/v1/fake/1` },
      items: [
        { item: 0, fields: ANSWER, blankFields: [], closeUp: closeUp('c_crop,h_360,w_480,x_160,y_45'), listingId: null },
        { item: 1, fields: BOTTLE, blankFields: [], closeUp: closeUp('c_crop,h_360,w_360,x_70,y_345'), listingId: null },
      ] })
    expect(t.gemini.jobs).toEqual(['many']); expect(t.storage.uploads).toHaveLength(1)
    const rec = await PhotoAnalysis.findOne()
    expect(rec).toMatchObject({ mode: 'many', status: 'done', provider: 'gemini', photo: { width: 1000, height: 750 } })
    expect([...rec.items[0].box]).toEqual([100, 200, 500, 600]); expect([...rec.items[1].searchWords]).toEqual(['bottle', 'flask'])
  })
  it('reuses the saved items for the same photo without calling the AI or uploading again', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    const a = await readMany(t.app, token); const b = await readMany(t.app, token)
    expect(b.body).toEqual(a.body); expect(t.gemini.calls).toBe(1); expect(t.storage.uploads).toHaveLength(1)
    expect(JSON.parse(t.logs[1])).toMatchObject({ event: 'photo_read', result: 'items', cached: true })
  })
  it('reads the same photo again when the other mode is picked', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }, { kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    const one = await read(t.app, token); const many = await readMany(t.app, token)
    expect(many.body.analysisId).not.toBe(one.body.analysisId); expect(t.gemini.jobs).toEqual(['one', 'many'])
    expect(await PhotoAnalysis.countDocuments()).toBe(2)
  })
  it('uses the whole photo for every item when Groq answered', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'error', status: 500 }], groqResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    const res = await readMany(t.app, token)
    expect(res.status).toBe(200); expect(res.body.provider).toBe('groq')
    expect(res.body.items.map((i) => i.closeUp)).toEqual([null, null]); expect(res.body.items.map((i) => i.fields)).toEqual([ANSWER, BOTTLE])
    const rec = await PhotoAnalysis.findOne(); expect(rec.items.map((i) => i.box)).toEqual([null, null])
    const again = await readMany(t.app, token)
    expect(again.body.items.map((i) => i.closeUp)).toEqual([null, null]); expect(t.groq.calls).toBe(1)
  })
  it('keeps a refused photo refused when the other mode is picked', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'blocked' }] }); const { token } = await signUpSeller(t.app)
    expect((await read(t.app, token)).status).toBe(422)
    const many = await readMany(t.app, token)
    expect(many.status).toBe(422); expect(many.body).toEqual({ error: "This photo can't be used." })
    expect(t.gemini.calls).toBe(1); expect(t.groq.calls).toBe(0); expect(await PhotoAnalysis.countDocuments()).toBe(1)
  })
  it('refuses an unknown mode and a third text field', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const bad = await read(t.app, token).field('mode', 'all')
    expect(bad.status).toBe(400); expect(bad.body).toEqual({ error: 'Please upload a photo.' })
    expect((await readMany(t.app, token).field('other', 'x')).status).toBe(400); expect(t.gemini.calls).toBe(0)
  })
  it('says when no items were found, and keeps that answer for the same photo', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { items: [] } }] }); const { token } = await signUpSeller(t.app)
    const first = await readMany(t.app, token)
    expect(first.status).toBe(200); expect(first.body).toMatchObject({ items: [], message: NONE })
    expect((await readMany(t.app, token)).body.message).toBe(NONE); expect(t.gemini.calls).toBe(1)
  })
  it('says when both AIs failed, and tries again next time', async () => {
    const fail = { kind: 'error', status: 500 }
    const t = makeTestApp({ geminiResults: [fail, fail], groqResults: [fail, fail] }); const { token } = await signUpSeller(t.app)
    const res = await readMany(t.app, token)
    expect(res.status).toBe(200); expect(res.body).toMatchObject({ items: [], provider: null, message: MANY_FAILED })
    await readMany(t.app, token); expect(t.gemini.calls).toBe(2); expect(t.storage.uploads).toHaveLength(1)
  })
  it('refuses a blocked photo, deletes it and never asks Groq', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'blocked' }] }); const { token } = await signUpSeller(t.app)
    const res = await readMany(t.app, token)
    expect(res.status).toBe(422); expect(t.storage.removed).toEqual(['fake/1']); expect(t.groq.calls).toBe(0)
  })
  it('counts a several-items read as one photo toward the daily limit', async () => {
    const t = makeTestApp({ config: { SELLER_DAILY_PHOTOS: '1' }, geminiResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    expect((await readMany(t.app, token, { fingerprint: fp(1) })).status).toBe(200)
    expect((await readMany(t.app, token, { fingerprint: fp(2) })).status).toBe(429)
  })
  it('gives a card without a close-up when the box is missing, bad or too small', async () => {
    const raw = { items: [{ ...ITEMS[0], box_2d: [0, 0, 40, 40] }, { ...ITEMS[1], box_2d: 'x' }, { ...ITEMS[1], box_2d: undefined }] }
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw }] }); const { token } = await signUpSeller(t.app)
    const res = await readMany(t.app, token)
    expect(res.body.items.map((i) => i.closeUp)).toEqual([null, null, null]); expect(res.body.items[1].fields).toEqual(BOTTLE)
  })
  it('marks the items that already have a live listing', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token, userId } = await signUpSeller(t.app)
    const first = await readMany(t.app, token)
    const live = await Listing.create({ ...BOTTLE, seller: userId, analysis: first.body.analysisId, item: 1, aiSuggestion: suggestion })
    await Listing.create({ ...ANSWER, seller: userId, analysis: first.body.analysisId, item: 0, deletedAt: new Date(), aiSuggestion: suggestion })
    expect((await readMany(t.app, token)).body.items.map((i) => i.listingId)).toEqual([null, live.id])
  })
  it('uploads the photo again for saved items whose photo was removed, with no AI call', async () => {
    const t = makeTestApp(); const { token, userId } = await signUpSeller(t.app)
    await PhotoAnalysis.create({ seller: userId, fingerprint: fp(1), mode: 'many', status: 'done', triedAt: new Date(t.clock.now()), photo: null,
      provider: 'gemini', items: [{ answer: ANSWER, blankFields: [], searchWords: ['desk'], box: [100, 200, 500, 600] }] })
    const res = await readMany(t.app, token)
    expect(res.status).toBe(200); expect(t.gemini.calls).toBe(0); expect(t.storage.uploads).toHaveLength(1)
    expect(res.body.items[0].closeUp).toEqual(closeUp('c_crop,h_360,w_480,x_160,y_45'))
  })
  it('logs the mode and the number of items', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }, { kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    await read(t.app, token); await readMany(t.app, token)
    expect(JSON.parse(t.logs[0])).toMatchObject({ event: 'photo_read', result: 'form', mode: 'one', items: null })
    expect(JSON.parse(t.logs[1])).toMatchObject({ event: 'photo_read', result: 'items', mode: 'many', items: 2, provider: 'gemini', cached: false })
  })
  it('keeps the one-item reply exactly as before, with or without the mode field', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const keys = ['analysisId', 'blankFields', 'fields', 'message', 'photo', 'provider']
    expect(Object.keys((await read(t.app, token)).body).sort()).toEqual(keys)
    expect(Object.keys((await read(t.app, token).field('mode', 'one')).body).sort()).toEqual(keys)
  })
})

describe('photo records from before several items', () => {
  it('get the one-item mode at start-up, and their saved answer is still used', async () => {
    const t = makeTestApp(); const { token, userId } = await signUpSeller(t.app)
    const { insertedId } = await PhotoAnalysis.collection.insertOne({ seller: new mongoose.Types.ObjectId(userId), fingerprint: fp(1), status: 'done',
      triedAt: new Date(t.clock.now()), tries: 1, photo: { publicId: 'fake/9', version: 1 }, answer: ANSWER, blankFields: [], searchWords: [], cleanups: 0 })
    expect(await fillMissingModes()).toBe(1)
    expect((await PhotoAnalysis.collection.findOne({ _id: insertedId })).mode).toBe('one')
    const res = await read(t.app, token)
    expect(res.status).toBe(200); expect(res.body.analysisId).toBe(String(insertedId))
    expect(t.gemini.calls).toBe(0); expect(t.storage.uploads).toHaveLength(0); expect(await PhotoAnalysis.countDocuments()).toBe(1)
  })
  it('skips an old record that would clash, and still fills the rest', async () => {
    const t = makeTestApp(); const { userId } = await signUpSeller(t.app)
    const seller = new mongoose.Types.ObjectId(userId)
    const old = (n) => ({ seller, fingerprint: fp(n), status: 'done', triedAt: new Date(t.clock.now()), tries: 1, photo: { publicId: 'fake/9', version: 1 }, answer: ANSWER, blankFields: [], searchWords: [], cleanups: 0 })
    const a = (await PhotoAnalysis.collection.insertOne(old(1))).insertedId
    await PhotoAnalysis.create({ seller, fingerprint: fp(1), mode: 'one', status: 'done', triedAt: new Date(t.clock.now()) })
    const c = (await PhotoAnalysis.collection.insertOne(old(2))).insertedId
    expect(await fillMissingModes()).toBe(1)
    expect((await PhotoAnalysis.collection.findOne({ _id: c })).mode).toBe('one')
    expect('mode' in (await PhotoAnalysis.collection.findOne({ _id: a }))).toBe(false)
  })
  it('allow one record per photo in each mode', async () => {
    const unique = (await PhotoAnalysis.collection.indexes()).filter((i) => i.unique)
    expect(unique.map((i) => i.key)).toEqual([{ seller: 1, fingerprint: 1, mode: 1 }])
  })
})
