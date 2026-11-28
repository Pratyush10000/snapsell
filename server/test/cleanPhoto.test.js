import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, ITEMS_ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'
beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
const readPhoto = (app, token, n = 1) => request(app).post('/api/photos/read').set(auth(token)).field('fingerprint', fp(n)).attach('photo', JPEG, 'p.jpg')
const clean = (app, token, id) => request(app).post(`/api/photos/${id}/clean`).set(auth(token)).send({})
const USED_UP = { error: 'Background removal is used up for today. You can still post with the original photo.' }

describe('POST /api/photos/:analysisId/clean', () => {
  it('refuses background removal for a photo with several items, and counts nothing', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token).field('mode', 'many')
    expect(await clean(t.app, token, r.analysisId)).toMatchObject({ status: 409, body: { error: 'Background removal works only for photos with one item.' } })
    expect(t.cleanChecker.calls).toBe(0); expect((await PhotoAnalysis.findOne()).cleanups).toBe(0)
  })
  it('cleans once, returns signed cleaned addresses, and a second call is free', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    const res = await clean(t.app, token, r.analysisId)
    expect(res.status).toBe(200); expect(res.body.cleanPhoto.thumbUrl).toContain('t_snapsell_nobg/t_snapsell_thumb_white')
    expect(t.cleanChecker.urls).toEqual([res.body.cleanPhoto.thumbUrl])
    expect(await PhotoAnalysis.findOne()).toMatchObject({ cleanups: 1, cleanedAt: expect.any(Date) })
    expect((await clean(t.app, token, r.analysisId)).status).toBe(200)
    expect(t.cleanChecker.calls).toBe(1); expect((await PhotoAnalysis.findOne()).cleanups).toBe(1)
  })
  it('two calls at once count once', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    const [a, b] = await Promise.all([clean(t.app, token, r.analysisId), clean(t.app, token, r.analysisId)])
    expect([a.status, b.status]).toEqual([200, 200]); expect((await PhotoAnalysis.findOne()).cleanups).toBe(1)
  })
  it("refuses another seller's record, a bad id, and a record without a photo", async () => {
    const t = makeTestApp(); const a = await signUpSeller(t.app, 'a@x.co'); const b = await signUpSeller(t.app, 'b@x.co')
    const { body: r } = await readPhoto(t.app, a.token)
    expect(await clean(t.app, b.token, r.analysisId)).toMatchObject({ status: 404, body: { error: 'Photo not found. Please upload it again.' } })
    expect((await clean(t.app, a.token, 'nope')).status).toBe(404)
    await PhotoAnalysis.updateOne({}, { $set: { photo: null } })
    expect(await clean(t.app, a.token, r.analysisId)).toMatchObject({ status: 409, body: { error: 'Please upload the photo again.' } })
  })
  it('stops at the seller limit and the app limit; the owner is exempt', async () => {
    const t = makeTestApp({ config: { SELLER_DAILY_CLEANUPS: '1', APP_DAILY_CLEANUPS: '2' } })
    const a = await signUpSeller(t.app, 'a@x.co')
    const r1 = (await readPhoto(t.app, a.token, 1)).body; const r2 = (await readPhoto(t.app, a.token, 2)).body
    expect((await clean(t.app, a.token, r1.analysisId)).status).toBe(200)
    expect(t.cleanChecker.calls).toBe(1)
    expect(await clean(t.app, a.token, r2.analysisId)).toMatchObject({ status: 429, body: USED_UP })
    expect(t.cleanChecker.calls).toBe(1)
    const b = await signUpSeller(t.app, 'b@x.co'); const c = await signUpSeller(t.app, 'c@x.co')
    expect((await clean(t.app, b.token, (await readPhoto(t.app, b.token, 3)).body.analysisId)).status).toBe(200)
    expect(t.cleanChecker.calls).toBe(2)
    expect((await clean(t.app, c.token, (await readPhoto(t.app, c.token, 4)).body.analysisId)).status).toBe(429)
    expect(t.cleanChecker.calls).toBe(2)
  })
  it('the owner is never stopped by clean-up limits', async () => {
    const pre = makeTestApp(); const { userId } = await signUpSeller(pre.app, 'o@x.co')
    const t = makeTestApp({ config: { OWNER_USER_ID: userId, SELLER_DAILY_CLEANUPS: '1', APP_DAILY_CLEANUPS: '1' } })
    const login = await request(t.app).post('/api/auth/login').send({ email: 'o@x.co', password: 'long-password' })
    const token = login.body.token
    for (const n of [1, 2]) expect((await clean(t.app, token, (await readPhoto(t.app, token, n)).body.analysisId)).status).toBe(200)
  })
  it('a failed check counts nothing and says so', async () => {
    const t = makeTestApp({ cleanResults: [{ ok: false, status: 400 }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    expect(await clean(t.app, token, r.analysisId)).toMatchObject({ status: 422, body: { error: "Couldn't remove the background for this photo." } })
    expect(await PhotoAnalysis.findOne()).toMatchObject({ cleanups: 0, cleanedAt: null })
    expect(t.logs.map((l) => JSON.parse(l)).find((l) => l.event === 'photo_clean')).toMatchObject({ result: 'failed', status: 400 })
  })
  it('cleaning again after a re-upload counts again', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    await clean(t.app, token, r.analysisId)
    await PhotoAnalysis.updateOne({}, { $set: { photo: null } })
    await readPhoto(t.app, token)
    await clean(t.app, token, r.analysisId)
    expect((await PhotoAnalysis.findOne()).cleanups).toBe(2)
  })
  it('a failed record that is cleaned, re-listed and cleaned again is checked and counted again', async () => {
    const down = { kind: 'error', status: 500 }
    const t = makeTestApp({ geminiResults: [down], groqResults: [down] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    expect((await PhotoAnalysis.findOne()).status).toBe('failed')
    expect((await clean(t.app, token, r.analysisId)).status).toBe(200)
    const posted = await request(t.app).post('/api/listings').set(auth(token)).send({ analysisId: r.analysisId, ...ANSWER })
    expect(posted.status).toBe(201)
    expect((await request(t.app).delete(`/api/listings/${posted.body.id}`).set(auth(token))).status).toBe(204)
    expect((await readPhoto(t.app, token)).status).toBe(200)
    expect((await clean(t.app, token, r.analysisId)).status).toBe(200)
    expect(t.cleanChecker.calls).toBe(2); expect((await PhotoAnalysis.findOne()).cleanups).toBe(2)
  })
  it('clean-ups take turns: six at once with the default limits give two 200s and four 429s', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const ids = []
    for (const n of [1, 2, 3, 4, 5, 6]) ids.push((await readPhoto(t.app, token, n)).body.analysisId)
    const replies = await Promise.all(ids.map((id) => clean(t.app, token, id)))
    expect(replies.map((r) => r.status).sort()).toEqual([200, 200, 429, 429, 429, 429])
    expect(t.cleanChecker.calls).toBe(2)
    const total = (await PhotoAnalysis.find()).reduce((sum, rec) => sum + rec.cleanups, 0)
    expect(total).toBe(2)
  })
  it('a photo that changes during the check is not counted and asks for a new upload', async () => {
    const swap = async () => {
      await PhotoAnalysis.updateOne({}, { $set: { 'photo.publicId': 'someone/new-photo', cleanedAt: null } })
      return { ok: true }
    }
    const t = makeTestApp({ cleanResults: [swap] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    expect(await clean(t.app, token, r.analysisId)).toMatchObject({ status: 409, body: { error: 'Please upload the photo again.' } })
    expect(await PhotoAnalysis.findOne()).toMatchObject({ cleanups: 0, cleanedAt: null })
  })
  it('with the app limit at 0, a normal seller is refused without a check and the owner still cleans', async () => {
    const pre = makeTestApp(); const owner = await signUpSeller(pre.app, 'o@x.co')
    const t = makeTestApp({ config: { OWNER_USER_ID: owner.userId, APP_DAILY_CLEANUPS: '0' } })
    const a = await signUpSeller(t.app, 'a@x.co')
    expect(await clean(t.app, a.token, (await readPhoto(t.app, a.token, 1)).body.analysisId)).toMatchObject({ status: 429, body: USED_UP })
    expect(t.cleanChecker.calls).toBe(0)
    const login = await request(t.app).post('/api/auth/login').send({ email: 'o@x.co', password: 'long-password' })
    expect((await clean(t.app, login.body.token, (await readPhoto(t.app, login.body.token, 2)).body.analysisId)).status).toBe(200)
    expect(t.cleanChecker.calls).toBe(1)
  })
})
