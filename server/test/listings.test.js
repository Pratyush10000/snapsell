import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
const readPhoto = (app, token, n = 1) => request(app).post('/api/photos/read').set(auth(token)).field('fingerprint', fp(n)).attach('photo', JPEG, 'p.jpg')
const post = (app, token, body) => request(app).post('/api/listings').set(auth(token)).send(body)

describe('listings', () => {
  it("saves the listing's words with the AI's search words, but never sends them", async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, searchWords: ['desk', 'writing table'] } }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    expect(res.status).toBe(201); expect(res.body).not.toHaveProperty('words'); expect(res.body).not.toHaveProperty('nameWords')
    const listing = await Listing.findOne().lean()
    expect(listing.nameWords).toEqual(['wooden', 'study', 'table', 'furniture', 'desk', 'writing'])
    expect(listing.words).toEqual(expect.arrayContaining(['desk', 'writing', 'solid', 'drawer', 'good']))
  })
  it('drops the AI search words when the seller changes the category', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, searchWords: ['desk'] } }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    await post(t.app, token, { analysisId: r.analysisId, ...ANSWER, category: 'Other' })
    const listing = await Listing.findOne().lean()
    expect(listing.nameWords).toEqual(['wooden', 'study', 'table', 'other']); expect(listing.words).not.toContain('desk')
  })
  it("drops the AI search words when the AI's category was not valid", async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, category: 'Tables', searchWords: ['desk'] } }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    expect((await Listing.findOne().lean()).words).not.toContain('desk')
  })
  it('posts a listing from a read photo and keeps the AI answer and changed fields', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER, title: 'Teak study table' })
    expect(res.status).toBe(201); expect(res.body).toMatchObject({ title: 'Teak study table', sellerName: 'Asha' })
    const listing = await Listing.findOne()
    expect(listing.aiSuggestion).toMatchObject({ provider: 'gemini', changedFields: ['title'], blankFields: [] })
    expect(listing.aiSuggestion.answer).toEqual((await PhotoAnalysis.findOne()).answer.toObject())
    expect(listing.aiSuggestion.answer).toEqual(ANSWER)
  })
  it("refuses another seller's photo record", async () => {
    const t = makeTestApp(); const a = await signUpSeller(t.app, 'a@x.co'); const b = await signUpSeller(t.app, 'b@x.co')
    const { body: r } = await readPhoto(t.app, a.token)
    expect((await post(t.app, b.token, { analysisId: r.analysisId, ...ANSWER })).status).toBe(404)
  })
  it('refuses a second live listing for the same photo', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    expect(res.status).toBe(409); expect(res.body).toEqual({ error: 'This photo is already in a listing.' })
  })
  it('checks every posted field', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER, price: 1.5 })
    expect(res.status).toBe(400); expect(res.body.fields).toHaveProperty('price')
  })
  it('lets the seller post by hand after the AI failed', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'error', status: 500 }], groqResults: [{ kind: 'error', status: 500 }] })
    const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    expect((await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })).status).toBe(201)
    expect((await Listing.findOne()).aiSuggestion.changedFields).toEqual([])
  })
  it("lists live listings newest first, 20 per page, with only the seller's name", async () => {
    const t = makeTestApp(); const { userId } = await signUpSeller(t.app)
    for (let i = 0; i < 21; i++) {
      const a = await PhotoAnalysis.create({ seller: userId, fingerprint: fp(100 + i), status: 'done', triedAt: new Date(), photo: { publicId: `fake/${i}`, version: 1 }, answer: ANSWER })
      await Listing.create({ ...ANSWER, title: `Item ${i}`, seller: userId, analysis: a._id, aiSuggestion: { answer: ANSWER, provider: 'fake', blankFields: [], changedFields: [] }, createdAt: new Date(Date.UTC(2026, 0, 1 + i)) })
    }
    const p1 = await request(t.app).get('/api/listings?page=1')
    expect(p1.body.listings).toHaveLength(20); expect(p1.body.hasMore).toBe(true); expect(p1.body.listings[0].title).toBe('Item 20')
    expect(JSON.stringify(p1.body)).not.toMatch(/email|passwordHash/)
    const p2 = await request(t.app).get('/api/listings?page=2')
    expect(p2.body.listings).toHaveLength(1); expect(p2.body.hasMore).toBe(false)
    expect((await request(t.app).get('/api/listings/not-an-id')).status).toBe(404)
  })
  it('treats a page number that is too big as page 1', async () => {
    const t = makeTestApp()
    const res = await request(t.app).get('/api/listings?page=1e21')
    expect(res.status).toBe(200); expect(res.body.page).toBe(1)
  })
  it('only the seller can delete; delete hides the listing and removes the photo', async () => {
    const t = makeTestApp(); const a = await signUpSeller(t.app, 'a@x.co'); const b = await signUpSeller(t.app, 'b@x.co')
    const { body: r } = await readPhoto(t.app, a.token); const { body: l } = await post(t.app, a.token, { analysisId: r.analysisId, ...ANSWER })
    expect((await request(t.app).delete(`/api/listings/${l.id}`).set(auth(b.token))).status).toBe(403)
    expect((await request(t.app).delete(`/api/listings/${l.id}`).set(auth(a.token))).status).toBe(204)
    expect((await request(t.app).get(`/api/listings/${l.id}`)).status).toBe(404)
    expect(t.storage.removed).toEqual(['fake/1']); expect((await PhotoAnalysis.findOne()).photo).toBeNull()
    expect(await Listing.findOne()).toMatchObject({ deletedAt: expect.any(Date) })
  })
  it('after deleting, the same photo can be listed again without another AI call', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token); const { body: l } = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    await request(t.app).delete(`/api/listings/${l.id}`).set(auth(token))
    const again = await readPhoto(t.app, token)
    expect(again.status).toBe(200); expect(t.gemini.calls).toBe(1); expect(t.storage.uploads).toHaveLength(2)
    expect((await post(t.app, token, { analysisId: again.body.analysisId, ...ANSWER })).status).toBe(201)
  })
  it('mine shows only my live listings', async () => {
    const t = makeTestApp(); const a = await signUpSeller(t.app, 'a@x.co'); const b = await signUpSeller(t.app, 'b@x.co')
    const { body: r } = await readPhoto(t.app, a.token); await post(t.app, a.token, { analysisId: r.analysisId, ...ANSWER })
    expect((await request(t.app).get('/api/listings/mine').set(auth(a.token))).body.listings).toHaveLength(1)
    expect((await request(t.app).get('/api/listings/mine').set(auth(b.token))).body.listings).toHaveLength(0)
  })
  const cleanIt = (app, token, id) => request(app).post(`/api/photos/${id}/clean`).set(auth(token)).send({})
  it('posts with the cleaned photo, and buyers see the cleaned addresses', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    await cleanIt(t.app, token, r.analysisId)
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER, cleanBackground: true })
    expect(res.status).toBe(201); expect(res.body.photo.thumbUrl).toContain('t_snapsell_nobg/t_snapsell_thumb_white')
    const list = await request(t.app).get('/api/listings')
    expect(list.body.listings[0].photo.fullUrl).toContain('t_snapsell_nobg/t_snapsell_full_white')
  })
  it('refuses cleanBackground without a clean-up', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    expect(await post(t.app, token, { analysisId: r.analysisId, ...ANSWER, cleanBackground: true }))
      .toMatchObject({ status: 409, body: { error: 'Please remove the background again.' } })
  })
  it('posts the original photo by default, even after a clean-up', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    await cleanIt(t.app, token, r.analysisId)
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    expect(res.body.photo.thumbUrl).toContain('t_snapsell_thumb/'); expect(res.body.photo.thumbUrl).not.toContain('nobg')
  })
})

describe('listing indexes and delete failures', () => {
it('has the partial unique index on analysis and item', async () => {
  const unique = (await Listing.collection.indexes()).filter((i) => i.unique)
  expect(unique.map((i) => i.key)).toEqual([{ analysis: 1, item: 1 }])
  expect(unique[0].partialFilterExpression).toEqual({ deletedAt: { $type: 'null' } })
})
  it('still answers 204 and keeps the photo when the photo removal fails', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token); const { body: l } = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER })
    t.storage.remove = async () => { throw new Error('network') }
    const res = await request(t.app).delete(`/api/listings/${l.id}`).set(auth(token))
    expect(res.status).toBe(204)
    expect((await PhotoAnalysis.findOne()).photo).not.toBeNull()
    expect(t.logs.some((line) => line.includes('listing_photo_remove_failed'))).toBe(true)
  })
})
