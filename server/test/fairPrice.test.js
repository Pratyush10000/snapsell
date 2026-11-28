import { describe, it, expect, vi, beforeAll, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import { Listing } from '../src/listings/listingModel.js'
import { listingWords } from '../src/search/listingWords.js'
import { makeTestApp, signUpSeller, JPEG, ANSWER, ITEMS_ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const auth = (token) => ({ Authorization: `Bearer ${token}` })
const make = (title, price, { category = 'Furniture', seller = new mongoose.Types.ObjectId(), aiPrice = null } = {}) => Listing.create({
  title, description: 'Used.', category, condition: 'Good', price, seller, analysis: new mongoose.Types.ObjectId(),
  aiSuggestion: { answer: aiPrice === null ? null : { ...ANSWER, price: aiPrice }, provider: 'gemini', blankFields: [], changedFields: [] },
  ...listingWords({ title, description: 'Used.', category, condition: 'Good' }) })
const threeStudyTables = async (seller) => { for (const price of [1000, 1200, 1400]) await make('Study table', price, seller ? { seller } : {}) }
const readPhoto = (app, token, n = 1) => request(app).post('/api/photos/read').set(auth(token)).field('fingerprint', fp(n)).attach('photo', JPEG, 'p.jpg')
const check = (app, token, query) => request(app).get('/api/listings/price-check').query(query).set(auth(token))
const NOT_FOUND = { error: 'Photo not found. Please upload it again.' }

describe('the price check on a listing', () => {
  it('tags a listing from 3 similar listings by other sellers, and never sends words', async () => {
    const t = makeTestApp(); const target = await make('Wooden study table', 1500, { aiPrice: 1400 }); await threeStudyTables()
    const res = await request(t.app).get(`/api/listings/${target.id}`)
    expect(res.body.priceCheck).toEqual({ label: 'Above usual', basis: 'listings', count: 3, low: 1000, middle: 1200, high: 1400 })
    expect(JSON.stringify(res.body)).not.toMatch(/nameWords|"words"/)
  })
  it('still shows the listing when the price check fails', async () => {
    const t = makeTestApp(); const target = await make('Wooden study table', 1500)
    const spy = vi.spyOn(Listing, 'aggregate').mockRejectedValueOnce(new Error('boom'))
    try {
      const res = await request(t.app).get(`/api/listings/${target.id}`)
      expect(res.status).toBe(200)
      expect(res.body.title).toBe('Wooden study table')
      expect(res.body.priceCheck).toBeNull()
      expect(t.logs).toContain('{"event":"price_check_failed"}')
    } finally {
      spy.mockRestore()
    }
  })
  it("falls back to the AI's estimate with fewer than 3 similar listings", async () => {
    const t = makeTestApp(); const target = await make('Wooden study table', 1500, { aiPrice: 2000 })
    await make('Study table', 1000); await make('Study table', 1200)
    expect((await request(t.app).get(`/api/listings/${target.id}`)).body.priceCheck).toEqual({ label: 'Good price', basis: 'ai', estimate: 2000 })
  })
  it("does not count the seller's own listings", async () => {
    const t = makeTestApp(); const seller = new mongoose.Types.ObjectId()
    const target = await make('Wooden study table', 1500, { seller, aiPrice: 1500 }); await threeStudyTables(seller)
    expect((await request(t.app).get(`/api/listings/${target.id}`)).body.priceCheck).toEqual({ label: 'Fair price', basis: 'ai', estimate: 1500 })
  })
  it('shows no tag when there is nothing to compare with', async () => {
    const t = makeTestApp(); const target = await make('Wooden study table', 1500)
    expect((await request(t.app).get(`/api/listings/${target.id}`)).body.priceCheck).toBeNull()
  })
})

describe('GET /api/listings/price-check', () => {
  it("needs a login and the seller's own photo", async () => {
    const t = makeTestApp(); const a = await signUpSeller(t.app, 'a@x.co'); const b = await signUpSeller(t.app, 'b@x.co')
    const { body: r } = await readPhoto(t.app, a.token)
    expect((await request(t.app).get('/api/listings/price-check').query({ analysisId: r.analysisId })).status).toBe(401)
    expect(await check(t.app, b.token, { analysisId: r.analysisId })).toMatchObject({ status: 404, body: NOT_FOUND })
    expect(await check(t.app, a.token, { analysisId: 'x' })).toMatchObject({ status: 404, body: NOT_FOUND })
  })
  it('gives the similar range, the estimate and the bands for a one-item draft', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token); await threeStudyTables()
    const res = await check(t.app, token, { analysisId: r.analysisId, title: 'Wooden study table', category: 'Furniture' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ similar: { count: 3, low: 1000, middle: 1200, high: 1400 }, estimate: 1500, bands: { goodAtMost: 960, aboveAtLeast: 1500 } })
  })
  it("uses the AI's search words only with the AI's own category", async () => {
    const t = makeTestApp({ geminiResults: [
      { kind: 'answer', raw: { ...ANSWER, title: 'Writing table', searchWords: ['desk'] } },
      { kind: 'answer', raw: { ...ANSWER, title: 'Writing table', category: 'Other', searchWords: ['desk'] } },
    ] })
    const { token } = await signUpSeller(t.app)
    const { body: same } = await readPhoto(t.app, token, 1); const { body: other } = await readPhoto(t.app, token, 2)
    for (const price of [1000, 1100, 1200]) await make('Desk table', price)
    const query = { title: 'Writing table', category: 'Furniture' }
    expect((await check(t.app, token, { ...query, analysisId: same.analysisId })).body.similar).toEqual({ count: 3, low: 1000, middle: 1100, high: 1200 })
    expect((await check(t.app, token, { ...query, analysisId: other.analysisId })).body.similar).toBeNull()
  })
  it('takes the estimate from the item of a several-items draft, and needs the item', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ITEMS_ANSWER }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token).field('mode', 'many')
    const query = { analysisId: r.analysisId, title: 'Steel water bottle', category: 'Home & Kitchen' }
    for (const item of [undefined, '5', '-1', 'x']) {
      expect(await check(t.app, token, { ...query, item })).toMatchObject({ status: 400, body: { error: 'Please choose an item from this photo.' } })
    }
    expect((await check(t.app, token, { ...query, item: '1' })).body).toEqual({ similar: null, estimate: 250, bands: { goodAtMost: 200, aboveAtLeast: 313 } })
  })
  it('compares with nothing for an unknown category, but keeps the estimate', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token); await threeStudyTables()
    expect((await check(t.app, token, { analysisId: r.analysisId, title: 'Wooden study table', category: 'Tables' })).body)
      .toEqual({ similar: null, estimate: 1500, bands: { goodAtMost: 1200, aboveAtLeast: 1875 } })
  })
  it('uses only the first 80 characters of the title', async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, searchWords: [] } }] }); const { token } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token); await threeStudyTables()
    const long = `${'x'.repeat(79)} study table`
    expect((await check(t.app, token, { analysisId: r.analysisId, title: long, category: 'Furniture' })).body.similar).toBeNull()
    expect((await check(t.app, token, { analysisId: r.analysisId, title: 'study table', category: 'Furniture' })).body.similar).not.toBeNull()
  })
  it("leaves out the seller's own listings", async () => {
    const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: ANSWER }] }); const { token, userId } = await signUpSeller(t.app)
    const { body: r } = await readPhoto(t.app, token); await threeStudyTables(new mongoose.Types.ObjectId(userId))
    expect((await check(t.app, token, { analysisId: r.analysisId, title: 'Wooden study table', category: 'Furniture' })).body.similar).toBeNull()
  })
})
