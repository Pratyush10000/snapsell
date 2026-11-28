import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, ITEMS, ITEMS_ANSWER, BOTTLE, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
const readPhoto = (app, token, n = 1) => request(app).post('/api/photos/read').set(auth(token)).field('fingerprint', fp(n)).attach('photo', JPEG, 'p.jpg')
const post = (app, token, body) => request(app).post('/api/listings').set(auth(token)).send(body)
const readMany = (app, token, n = 1) => readPhoto(app, token, n).field('mode', 'many')
const FAKE = 'https://fake.cloudinary.test'
const CROP0 = 'c_crop,h_360,w_480,x_160,y_45'
const many = (raw = ITEMS_ANSWER) => makeTestApp({ geminiResults: [{ kind: 'answer', raw }] })
const del = (app, token, id) => request(app).delete(`/api/listings/${id}`).set(auth(token))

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

describe('listings from a photo with several items', () => {
  it('posts an item with its close-up, and buyers see the close-up everywhere', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, closeUp: true })
    expect(res.status).toBe(201); expect(res.body.photo.thumbUrl).toBe(`${FAKE}/s--fake--/${CROP0}/t_snapsell_thumb/v1/fake/1`)
    expect((await request(t.app).get(`/api/listings/${res.body.id}`)).body.photo.fullUrl).toBe(`${FAKE}/s--fake--/${CROP0}/t_snapsell_full/v1/fake/1`)
    expect((await request(t.app).get('/api/listings')).body.listings[0].photo).toEqual(res.body.photo)
    expect(await Listing.findOne().lean()).toMatchObject({ item: 0, photoBox: [100, 200, 500, 600], cleanBackground: false })
  })
  it('posts an item with the whole photo when the seller asks', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, item: 1, ...BOTTLE, closeUp: false })
    expect(res.status).toBe(201); expect(res.body.photo.thumbUrl).toBe(`${FAKE}/t_snapsell_thumb/v1/fake/1`)
    expect((await Listing.findOne().lean()).photoBox).toBeNull()
  })
  it('uses the whole photo when the item has no close-up, even if one is asked for', async () => {
    const t = many({ items: [{ ...ITEMS[0], box_2d: 'x' }] }); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, closeUp: true })
    expect(res.body.photo.thumbUrl).toBe(`${FAKE}/t_snapsell_thumb/v1/fake/1`); expect((await Listing.findOne().lean()).photoBox).toBeNull()
  })
  it('refuses a missing or unknown item number', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    for (const item of [undefined, null, '0', -1, 2, 1.5]) {
      const res = await post(t.app, token, { analysisId: r.analysisId, item, ...ANSWER, closeUp: true })
      expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'Please choose an item from this photo.' })
    }
    expect(await Listing.countDocuments()).toBe(0)
  })
  it('refuses the same item twice, and lets the other item be posted', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    expect((await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER })).status).toBe(201)
    const again = await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER })
    expect(again.status).toBe(409); expect(again.body).toEqual({ error: 'This item is already in a listing.' })
    expect((await post(t.app, token, { analysisId: r.analysisId, item: 1, ...BOTTLE })).status).toBe(201)
  })
  it('two posts of the same item at once make only one listing', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const body = { analysisId: r.analysisId, item: 1, ...BOTTLE, closeUp: true }
    const [a, b] = await Promise.all([post(t.app, token, body), post(t.app, token, body)])
    expect([a.status, b.status].sort()).toEqual([201, 409]); expect(await Listing.countDocuments()).toBe(1)
  })
  it('refuses background removal for an item', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, cleanBackground: true })
    expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'Background removal works only for photos with one item.' })
  })
  it("keeps the item's own AI answer, changed fields and search words", async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    await post(t.app, token, { analysisId: r.analysisId, item: 1, ...BOTTLE, title: 'Steel bottle', closeUp: true })
    const bottle = await Listing.findOne({ item: 1 }).lean()
    expect(bottle.aiSuggestion).toEqual({ answer: BOTTLE, provider: 'gemini', blankFields: [], changedFields: ['title'] })
    expect(bottle.nameWords).toContain('flask')
    await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, category: 'Other' })
    expect((await Listing.findOne({ item: 0 }).lean()).words).not.toContain('desk')
  })
  it('ignores item and closeUp for a one-item photo', async () => {
    const t = makeTestApp(); const { token } = await signUpSeller(t.app); const { body: r } = await readPhoto(t.app, token)
    const res = await post(t.app, token, { analysisId: r.analysisId, ...ANSWER, item: 3, closeUp: true })
    expect(res.status).toBe(201); expect(res.body.photo.thumbUrl).toBe(`${FAKE}/t_snapsell_thumb/v1/fake/1`)
    expect(await Listing.findOne().lean()).toMatchObject({ item: null, photoBox: null })
  })
  it('deleting one of two listings keeps the photo; deleting the last one removes it', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const { body: a } = await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, closeUp: true })
    const { body: b } = await post(t.app, token, { analysisId: r.analysisId, item: 1, ...BOTTLE, closeUp: true })
    expect((await del(t.app, token, a.id)).status).toBe(204)
    expect(t.storage.removed).toEqual([]); expect((await PhotoAnalysis.findOne()).photo).not.toBeNull()
    expect((await request(t.app).get(`/api/listings/${b.id}`)).body.photo).toEqual(b.photo)
    expect((await del(t.app, token, b.id)).status).toBe(204)
    expect(t.storage.removed).toEqual(['fake/1']); expect((await PhotoAnalysis.findOne()).photo).toBeNull()
  })
  it('after the last listing is deleted, the same photo shows its items again with no AI call', async () => {
    const t = many(); const { token } = await signUpSeller(t.app); const { body: r } = await readMany(t.app, token)
    const { body: l } = await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, closeUp: true })
    await del(t.app, token, l.id)
    const again = await readMany(t.app, token)
    expect(again.status).toBe(200); expect(t.gemini.calls).toBe(1); expect(t.storage.uploads).toHaveLength(2)
    expect(again.body.items[0]).toMatchObject({ listingId: null, closeUp: { thumbUrl: `${FAKE}/s--fake--/${CROP0}/t_snapsell_thumb/v1/fake/2` } })
    expect((await post(t.app, token, { analysisId: r.analysisId, item: 0, ...ANSWER, closeUp: true })).status).toBe(201)
  })
})
