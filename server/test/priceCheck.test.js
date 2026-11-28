import { it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import mongoose from 'mongoose'
import { Listing } from '../src/listings/listingModel.js'
import { listingWords } from '../src/search/listingWords.js'
import { keyWordsOf, summarizePrices, priceBands, priceLabel, findSimilarPrices, priceReference } from '../src/listings/priceCheck.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const OTHER = new mongoose.Types.ObjectId()
const ME = new mongoose.Types.ObjectId()
const make = (title, price, { category = 'Furniture', seller = OTHER, deletedAt = null } = {}) => Listing.create({
  title, description: 'Used.', category, condition: 'Good', price, seller, analysis: new mongoose.Types.ObjectId(), deletedAt,
  aiSuggestion: { answer: null, provider: 'gemini', blankFields: [], changedFields: [] },
  ...listingWords({ title, description: 'Used.', category, condition: 'Good' }) })
const similar = (keyWords, extra = {}) => findSimilarPrices({ category: 'Furniture', keyWords, titleKeyWords: keyWords, excludeSellerId: ME, ...extra })

it("leaves out the category's own words", () => {
  expect(keyWordsOf({ nameWords: ['wooden', 'study', 'table', 'furniture', 'desk'], category: 'Furniture' })).toEqual(['wooden', 'study', 'table', 'desk'])
  expect(keyWordsOf({ nameWords: ['steel', 'bottle', 'home', 'kitchen'], category: 'Home & Kitchen' })).toEqual(['steel', 'bottle'])
  expect(keyWordsOf({ nameWords: undefined, category: 'Other' })).toEqual([])
})
it('summarises at least 3 prices with the middle one and the range', () => {
  expect(summarizePrices([1200, 1000])).toBeNull()
  expect(summarizePrices([1400, 1000, 1200])).toEqual({ count: 3, low: 1000, middle: 1200, high: 1400 })
  expect(summarizePrices([1000, 1100, 1300, 1400])).toEqual({ count: 4, low: 1000, middle: 1200, high: 1400 })
  expect(summarizePrices([4, 1, 3, 2]).middle).toBe(3)
  expect(summarizePrices([100, 900, 1000, 1100, 5000])).toEqual({ count: 5, low: 900, middle: 1000, high: 1100 })
})
it('turns a reference price into the two bands', () => {
  expect(priceBands(1000)).toEqual({ goodAtMost: 800, aboveAtLeast: 1250 })
  expect(priceBands(999)).toEqual({ goodAtMost: 799, aboveAtLeast: 1249 })
  expect(priceBands(0)).toBeNull(); expect(priceBands(null)).toBeNull()
})
it('labels a price at each boundary', () => {
  const bands = { goodAtMost: 800, aboveAtLeast: 1250 }
  expect(priceLabel(800, bands)).toBe('Good price'); expect(priceLabel(0, bands)).toBe('Good price')
  expect(priceLabel(801, bands)).toBe('Fair price'); expect(priceLabel(1249, bands)).toBe('Fair price')
  expect(priceLabel(1250, bands)).toBe('Above usual'); expect(priceLabel(1000, null)).toBeNull()
})
it('finds same-category listings that share enough key words, most shared first, then newest', async () => {
  await make('Study table', 1000); await make('Wooden study table', 2000); await make('Study table with drawer', 1500)
  await make('Wooden chair', 300); await make('Study table', 999, { category: 'Other' })
  expect(await similar(['wooden', 'study', 'table'])).toEqual([2000, 1500, 1000])
})
it('needs only one shared word when the item has one key word', async () => {
  await make('Dell laptop', 30000, { category: 'Electronics' })
  expect(await findSimilarPrices({ category: 'Electronics', keyWords: ['laptop'], titleKeyWords: ['laptop'], excludeSellerId: ME })).toEqual([30000])
})
it("never matches on the category's own words", async () => {
  await make('Furniture', 500); await make('Old furniture', 700)
  const keyWords = keyWordsOf({ nameWords: listingWords({ title: 'Furniture', description: '', category: 'Furniture', condition: '' }).nameWords, category: 'Furniture' })
  expect(keyWords).toEqual([]); expect(await similar(keyWords)).toEqual([])
})
it('leaves out the listing itself, the same seller and deleted listings', async () => {
  const self = await make('Study table', 1000)
  await make('Study table', 1100, { seller: ME }); await make('Study table', 1200, { deletedAt: new Date() }); await make('Study table', 1300)
  expect(await similar(['study', 'table'], { excludeListingId: self._id })).toEqual([1300])
})
it('uses at most the 10 closest', async () => {
  for (let n = 1; n <= 11; n += 1) await make('Study table', n)
  expect(await similar(['study', 'table'])).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
})
it('bases the bands on similar listings first, then on the estimate', async () => {
  for (const price of [1000, 1200, 1400]) await make('Study table', price)
  expect(await priceReference({ category: 'Furniture', keyWords: ['study', 'table'], titleKeyWords: ['study', 'table'], excludeSellerId: ME, estimate: 5000 })).toEqual({
    similar: { count: 3, low: 1000, middle: 1200, high: 1400 }, estimate: 5000, bands: { goodAtMost: 960, aboveAtLeast: 1500 } })
  expect(await priceReference({ category: 'Furniture', keyWords: ['sofa'], titleKeyWords: ['sofa'], excludeSellerId: ME, estimate: 5000 })).toEqual({
    similar: null, estimate: 5000, bands: { goodAtMost: 4000, aboveAtLeast: 6250 } })
})
it('ignores an estimate that is not a whole number of 0 or more', async () => {
  for (const estimate of [null, undefined, -1, 1.5, '900']) {
    expect(await priceReference({ category: 'Furniture', keyWords: ['sofa'], titleKeyWords: ['sofa'], excludeSellerId: ME, estimate })).toEqual({ similar: null, estimate: null, bands: null })
  }
})
it("doesn't count a listing that matches only through AI words", async () => {
  const title = 'Office chair'
  await Listing.create({ title, description: 'Used.', category: 'Furniture', condition: 'Good', price: 500, seller: OTHER, analysis: new mongoose.Types.ObjectId(),
    aiSuggestion: { answer: null, provider: 'gemini', blankFields: [], changedFields: [] },
    ...listingWords({ title, description: 'Used.', category: 'Furniture', condition: 'Good', aiWords: ['computer chair', 'desk chair', 'work chair', 'office chair'] }) })
  expect(await findSimilarPrices({ category: 'Furniture', titleKeyWords: ['wooden', 'study', 'table'],
    keyWords: ['wooden', 'study', 'table', 'computer', 'desk', 'work', 'office'], excludeSellerId: ME })).toEqual([])
})
it('still finds a listing through an AI word that matches the title', async () => {
  const title = 'Wooden wardrobe'
  await Listing.create({ title, description: 'Used.', category: 'Furniture', condition: 'Good', price: 4000, seller: OTHER, analysis: new mongoose.Types.ObjectId(),
    aiSuggestion: { answer: null, provider: 'gemini', blankFields: [], changedFields: [] },
    ...listingWords({ title, description: 'Used.', category: 'Furniture', condition: 'Good', aiWords: ['almirah'] }) })
  expect(await findSimilarPrices({ category: 'Furniture', titleKeyWords: ['almirah'], keyWords: ['almirah', 'wardrobe'], excludeSellerId: ME })).toEqual([4000])
})
