import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, fp } from './helpers/testApp.js'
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
    const res = await read(t.app, token, { xff: '81.2.69.160' })
    expect(res.body.provider).toBe('groq'); expect(t.gemini.calls).toBe(0)
  })
  it('a faked left-most X-Forwarded-For entry does not change the country', async () => {
    const t = makeTestApp({ countries: { '49.36.0.1': 'IN', '81.2.69.160': 'GB' } }); const { token } = await signUpSeller(t.app)
    const res = await read(t.app, token, { xff: '49.36.0.1, 81.2.69.160' })
    expect(res.body.provider).toBe('groq')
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
