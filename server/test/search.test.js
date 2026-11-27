import { it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import { Listing } from '../src/listings/listingModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { listingWords, fillMissingWords } from '../src/search/listingWords.js'
import { makeTestApp, signUpSeller, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
let n = 0
async function addListing(seller, { title, price = 1000, category = 'Furniture', description = 'In fine shape.', condition = 'Good', aiWords = [], daysAgo = 0, deleted = false }) {
  n += 1
  const analysis = await PhotoAnalysis.create({ seller, fingerprint: fp(1000 + n), status: 'done', triedAt: new Date(), photo: { publicId: `fake/${n}`, version: 1 } })
  return Listing.create({ title, description, category, condition, price, seller, analysis: analysis._id,
    aiSuggestion: { answer: null, provider: 'fake', blankFields: [], changedFields: [] },
    deletedAt: deleted ? new Date() : null, createdAt: new Date(Date.UTC(2026, 10, 27) - daysAgo * 86400000),
    ...listingWords({ title, description, category, condition, aiWords }) })
}
const search = (app, q, page = 1) => request(app).get('/api/listings').query({ q, page })
const titles = (res) => res.body.listings.map((listing) => listing.title)
async function setUp() { const t = makeTestApp(); const { userId } = await signUpSeller(t.app); return { t, userId } }

it('puts listings with more of the words first, then the cheapest for "cheap"', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table', price: 2500 })
  await addListing(userId, { title: 'Wooden study table', price: 1800 })
  await addListing(userId, { title: 'Table lamp', price: 300, category: 'Home & Kitchen' })
  await addListing(userId, { title: 'Study lamp', price: 200, category: 'Home & Kitchen' })
  await addListing(userId, { title: 'Office chair', price: 900 })
  const res = await search(t.app, 'cheap study table')
  expect(res.status).toBe(200)
  expect(titles(res)).toEqual(['Wooden study table', 'Study table', 'Study lamp', 'Table lamp'])
  expect(res.body).toMatchObject({ page: 1, hasMore: false, understood: { words: ['study', 'table'], maxPrice: null, cheapestFirst: true } })
})
it('puts a listing with the words in its name above one with them only in the description', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table', daysAgo: 2 })
  await addListing(userId, { title: 'Wooden desk', description: 'Great with a study table.', daysAgo: 0 })
  expect(titles(await search(t.app, 'study table'))).toEqual(['Study table', 'Wooden desk'])
})
it('finds a study table for "desk" through the AI words', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Wooden study table', aiWords: ['desk', 'writing table'] })
  await addListing(userId, { title: 'Teak study table' })
  expect(titles(await search(t.app, 'desk'))).toEqual(['Wooden study table'])
})
it('shows only listings up to the price limit', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table', price: 2500 }); await addListing(userId, { title: 'Wooden study table', price: 1800 })
  const res = await search(t.app, 'table under 2000')
  expect(titles(res)).toEqual(['Wooden study table']); expect(res.body.understood).toEqual({ words: ['table'], maxPrice: 2000, cheapestFirst: false })
})
it('lists everything that passes the price limit when there are no words', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Chair', price: 900, daysAgo: 2 })
  await addListing(userId, { title: 'Lamp', price: 300, daysAgo: 1, category: 'Home & Kitchen' })
  await addListing(userId, { title: 'Sofa', price: 5000, daysAgo: 0 })
  expect(titles(await search(t.app, 'the !!!'))).toEqual(['Sofa', 'Lamp', 'Chair'])
  expect(titles(await search(t.app, 'cheap'))).toEqual(['Lamp', 'Chair', 'Sofa'])
  const res = await search(t.app, 'under 1000')
  expect(titles(res)).toEqual(['Lamp', 'Chair']); expect(res.body.understood).toEqual({ words: [], maxPrice: 1000, cheapestFirst: false })
})
it('never shows deleted listings', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table', deleted: true }); await addListing(userId, { title: 'Study lamp', category: 'Home & Kitchen' })
  expect(titles(await search(t.app, 'study'))).toEqual(['Study lamp'])
  expect(titles(await search(t.app, 'cheap'))).toEqual(['Study lamp'])
})
it('says nothing matched with an empty list', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table' })
  expect((await search(t.app, 'xylophone')).body)
    .toEqual({ listings: [], page: 1, hasMore: false, understood: { words: ['xylophone'], maxPrice: null, cheapestFirst: false } })
})
it('pages through listings that tie on everything without repeats or gaps', async () => {
  const { t, userId } = await setUp()
  for (let i = 0; i < 25; i++) await addListing(userId, { title: `Chair ${i}`, price: 500 })
  const p1 = await search(t.app, 'chair', 1); const p2 = await search(t.app, 'chair', 2)
  expect(p1.body.listings).toHaveLength(20); expect(p1.body.hasMore).toBe(true)
  expect(p2.body.listings).toHaveLength(5); expect(p2.body.hasMore).toBe(false)
  expect(new Set([...titles(p1), ...titles(p2)]).size).toBe(25)
})
it("gives exactly today's reply when there is no search", async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table' })
  for (const path of ['/api/listings?page=1', '/api/listings?q=&page=1', '/api/listings?q=%20%20&page=1', '/api/listings?q=a&q=b&page=1']) {
    const res = await request(t.app).get(path)
    expect(res.status).toBe(200); expect(Object.keys(res.body).sort()).toEqual(['hasMore', 'listings', 'page']); expect(titles(res)).toEqual(['Study table'])
  }
})
it('treats odd characters as plain text', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Study table' })
  const res = await search(t.app, 'table $where .* ( & "')
  expect(res.status).toBe(200); expect(res.body.understood.words).toEqual(['table', 'where']); expect(titles(res)).toEqual(['Study table'])
})
it('finds an old listing once its words are filled', async () => {
  const { t, userId } = await setUp()
  await Listing.collection.insertOne({ title: 'Teak almirah', description: 'Two doors.', category: 'Furniture', condition: 'Good', price: 4000,
    seller: new mongoose.Types.ObjectId(userId), analysis: new mongoose.Types.ObjectId(), aiSuggestion: { answer: null, provider: null, blankFields: [], changedFields: [] },
    cleanBackground: false, deletedAt: null, createdAt: new Date(), updatedAt: new Date() })
  expect(titles(await search(t.app, 'almirah'))).toEqual([])
  await fillMissingWords()
  expect(titles(await search(t.app, 'almirah'))).toEqual(['Teak almirah'])
})
it('allows 120 searches a minute from one address', async () => {
  const t = makeTestApp()
  for (let i = 0; i < 120; i++) expect((await search(t.app, 'chair')).status).toBe(200)
  const res = await search(t.app, 'chair')
  expect(res.status).toBe(429); expect(res.body).toEqual({ error: 'Too many tries. Please wait a few minutes.' })
})

it('puts the item the buyer named above listings that only share condition words', async () => {
  const { t, userId } = await setUp()
  await addListing(userId, { title: 'Three seater sofa', description: 'Soft cushions.', condition: 'Like new', daysAgo: 2 })
  await addListing(userId, { title: 'Dell laptop', description: 'In good condition, battery lasts 3 hours.', category: 'Electronics', condition: 'Good', daysAgo: 0 })
  await addListing(userId, { title: 'Redmi phone', description: 'Works well.', category: 'Mobiles & Tablets', condition: 'Good', daysAgo: 1 })
  await addListing(userId, { title: 'Wooden chair', description: 'Sturdy.', condition: 'Like new', daysAgo: 0 })
  expect(titles(await search(t.app, 'good condition sofa'))[0]).toBe('Three seater sofa')
  expect(titles(await search(t.app, 'phone like new'))[0]).toBe('Redmi phone')
})
