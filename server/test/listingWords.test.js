import { it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import mongoose from 'mongoose'
import { listingWords, fillMissingWords } from '../src/search/listingWords.js'
import { Listing } from '../src/listings/listingModel.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const AI_NONE = { answer: null, provider: null, blankFields: [], changedFields: [] }

it('builds name words from the title, category and AI words, and all words with the description and condition', () =>
  expect(listingWords({ title: 'Wooden study table', description: 'Solid wood with one drawer.', category: 'Furniture', condition: 'Like new', aiWords: ['desk', 'writing table'] })).toEqual({
    nameWords: ['wooden', 'study', 'table', 'furniture', 'desk', 'writing'],
    words: ['wooden', 'study', 'table', 'furniture', 'desk', 'writing', 'solid', 'wood', 'one', 'drawer', 'like', 'new'],
  }))
it('splits a category name into its words and needs no AI words', () =>
  expect(listingWords({ title: 'Samsung phone', description: 'Works well.', category: 'Mobiles & Tablets', condition: 'Good' }).nameWords)
    .toEqual(['samsung', 'phone', 'mobile', 'tablet']))
it('fills words for old listings only, once', async () => {
  const seller = new mongoose.Types.ObjectId()
  await Listing.collection.insertOne({ title: 'Teak study table', description: 'Solid.', category: 'Furniture', condition: 'Good', price: 900,
    seller, analysis: new mongoose.Types.ObjectId(), aiSuggestion: AI_NONE, cleanBackground: false, deletedAt: null, createdAt: new Date(), updatedAt: new Date() })
  const posted = await Listing.create({ title: 'Pine desk', description: 'Light.', category: 'Furniture', condition: 'Good', price: 500,
    seller, analysis: new mongoose.Types.ObjectId(), aiSuggestion: AI_NONE, words: ['custom'], nameWords: ['custom'] })
  expect(await fillMissingWords()).toBe(1)
  const old = await Listing.findOne({ title: 'Teak study table' }).lean()
  expect(old.nameWords).toEqual(['teak', 'study', 'table', 'furniture'])
  expect(old.words).toEqual(['teak', 'study', 'table', 'furniture', 'solid', 'good'])
  expect((await Listing.findById(posted._id).lean()).words).toEqual(['custom'])
  expect(await fillMissingWords()).toBe(0)
})
