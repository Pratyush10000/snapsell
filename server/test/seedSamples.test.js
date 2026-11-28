import { it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import fs from 'node:fs'
import mongoose from 'mongoose'
import request from 'supertest'
import { seedSamples, runSampleSeed } from '../src/seed/seedSamples.js'
import { Listing } from '../src/listings/listingModel.js'
import { User } from '../src/auth/userModel.js'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { checkLimits } from '../src/photos/limits.js'
import { CATEGORIES, CONDITIONS, PRICE_MAX, FIELDS } from '../src/listings/listingRules.js'
import { createFakeStorage } from '../src/storage/fakeStorage.js'
import { makeTestApp, JPEG, ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const readSamples = () => JSON.parse(fs.readFileSync(new URL('../seed/samples.json', import.meta.url), 'utf8'))

it('has 15 valid samples with their photos', () => {
  const samples = readSamples()
  expect(samples).toHaveLength(15)
  for (const s of samples) {
    expect(CATEGORIES).toContain(s.category); expect(CONDITIONS).toContain(s.condition)
    expect(Number.isInteger(s.price) && s.price >= 0 && s.price <= PRICE_MAX).toBe(true)
    expect(s.title.length).toBeGreaterThanOrEqual(1); expect(s.title.length).toBeLessThanOrEqual(80)
    expect(s.description.length).toBeGreaterThanOrEqual(1); expect(s.description.length).toBeLessThanOrEqual(1000)
    expect(s.description).not.toMatch(/not included/i)
    expect(s.searchWords.length).toBeGreaterThanOrEqual(3); expect(s.searchWords.length).toBeLessThanOrEqual(6)
    for (const word of s.searchWords) expect(word).toMatch(/^[a-z0-9]+( [a-z0-9]+)*$/)
    const bytes = fs.readFileSync(new URL(`../seed/photos/${s.file}`, import.meta.url))
    expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
  }
  const tables = samples.filter((s) => s.title.toLowerCase().includes('study table'))
  expect(tables).toHaveLength(3); expect(tables.every((s) => s.category === 'Furniture')).toBe(true)
})
it('adds the sample listings once', async () => {
  const storage = createFakeStorage()
  expect(await seedSamples({ storage, now: Date.now })).toEqual({ created: 15, updated: 0, existing: 0, skipped: 0 })
  expect(await seedSamples({ storage, now: Date.now })).toEqual({ created: 0, updated: 0, existing: 15, skipped: 0 })
  expect(storage.uploads).toHaveLength(15); expect(await Listing.countDocuments()).toBe(15)
  const seller = await User.findOne({ email: 'samples@snapsell.invalid' }).lean(); expect(seller).toMatchObject({ name: 'SnapSell Samples', isGuest: false })
  const one = await Listing.findOne({ title: 'Wooden study table' }).lean()
  expect(one.nameWords).toEqual(expect.arrayContaining(['wooden', 'study', 'table', 'desk', 'writing', 'computer'])); expect(one.aiSuggestion.answer).toBeNull()
})
it('never uses up the daily photo limit, and never counts as AI fields kept', async () => {
  const time = Date.now()
  await seedSamples({ storage: createFakeStorage(), now: () => time })
  const records = await PhotoAnalysis.find().lean()
  expect(records).toHaveLength(15)
  for (const record of records) expect(record).toMatchObject({ tries: 0, triedAt: new Date(time), blankFields: FIELDS })
  for (const listing of await Listing.find().lean()) expect(listing.aiSuggestion.blankFields).toEqual(FIELDS)
  const other = new mongoose.Types.ObjectId().toString()
  expect(await checkLimits({ sellerId: other, now: time + 1000, sellerDailyPhotos: 10, appDailyPhotos: 1 })).toEqual({ ok: true })
})
it('keeps the sample listings in step with the data file', async () => {
  const storage = createFakeStorage(); const samples = readSamples()
  await seedSamples({ storage, now: Date.now, samples })
  const renamed = samples.map((s) => (s.file === 'study-table-wooden.jpg' ? { ...s, title: 'Big wooden study table' } : s))
  expect(await seedSamples({ storage, now: Date.now, samples: renamed })).toEqual({ created: 0, updated: 1, existing: 14, skipped: 0 })
  const one = await Listing.findOne({ title: 'Big wooden study table' }).lean()
  expect(one.nameWords).toContain('big'); expect(await Listing.countDocuments()).toBe(15); expect(storage.uploads).toHaveLength(15)
  const repriced = renamed.map((s) => (s.file === 'guitar.jpg' ? { ...s, price: 2800 } : s))
  expect(await seedSamples({ storage, now: Date.now, samples: repriced })).toEqual({ created: 0, updated: 1, existing: 14, skipped: 0 })
  expect((await Listing.findOne({ title: 'Acoustic guitar' }).lean()).price).toBe(2800)
  expect(await seedSamples({ storage, now: Date.now, samples: repriced })).toEqual({ created: 0, updated: 0, existing: 15, skipped: 0 })
})
it('keeps going when a photo upload fails, and says how many were skipped', async () => {
  const storage = createFakeStorage(); storage.failNextUpload(); const logs = []
  await runSampleSeed({ storage, now: Date.now, log: (l) => logs.push(l) })
  expect(logs).toEqual([
    JSON.stringify({ event: 'samples_seeded', created: 14, updated: 0 }),
    JSON.stringify({ event: 'samples_upload_failed', count: 1 }),
  ])
  await runSampleSeed({ storage, now: Date.now, log: (l) => logs.push(l) })
  expect(logs.slice(2)).toEqual([JSON.stringify({ event: 'samples_seeded', created: 1, updated: 0 })])
  await runSampleSeed({ storage, now: Date.now, log: (l) => logs.push(l) })
  expect(logs).toHaveLength(3); expect(await Listing.countDocuments()).toBe(15)
})
it('logs a failure and never throws', async () => {
  const logs = []
  const now = () => { throw new Error('clock broke') }
  await runSampleSeed({ storage: createFakeStorage(), now, log: (l) => logs.push(l) })
  expect(logs).toEqual([JSON.stringify({ event: 'samples_seed_failed' })])
})
it("gives a guest's study table a price range from the sample tables", async () => {
  const t = makeTestApp({ geminiResults: [{ kind: 'answer', raw: { ...ANSWER, title: 'Wooden study table', searchWords: [] } }] })
  await seedSamples({ storage: t.storage, now: Date.now })
  const { body: guest } = await request(t.app).post('/api/auth/demo').send({})
  const { body: r } = await request(t.app).post('/api/photos/read').set('Authorization', `Bearer ${guest.token}`).field('fingerprint', fp(1)).attach('photo', JPEG, 'p.jpg')
  const res = await request(t.app).get('/api/listings/price-check').query({ analysisId: r.analysisId, title: 'Wooden study table', category: 'Furniture' }).set('Authorization', `Bearer ${guest.token}`)
  expect(res.body.similar).toEqual({ count: 3, low: 1200, middle: 1800, high: 2200 })
})
it('lets buyers find the samples with plain words', async () => {
  const t = makeTestApp()
  await seedSamples({ storage: t.storage, now: Date.now })
  const titles = async (q) => (await request(t.app).get('/api/listings').query({ q })).body.listings.map((l) => l.title)
  expect(await titles('chair under 1000')).toEqual(['Office chair with wheels'])
  expect((await titles('phone'))[0]).toBe('Android smartphone, 32 GB')
  expect((await titles('desk')).slice(0, 3).sort()).toEqual(['Simple study table', 'Study table with metal legs', 'Wooden study table'])
})
it("finds the samples for the home page's three example searches", async () => {
  const t = makeTestApp()
  await seedSamples({ storage: t.storage, now: Date.now })
  const titles = async (q) => (await request(t.app).get('/api/listings').query({ q })).body.listings.map((l) => l.title)
  expect((await titles('cheap study table')).slice(0, 3)).toEqual(['Simple study table', 'Wooden study table', 'Study table with metal legs'])
  expect(await titles('cycle under 5000')).toEqual(['Mountain bike, 26 inch'])
  expect(await titles('gym')).toEqual(['Pair of iron dumbbells'])
})
