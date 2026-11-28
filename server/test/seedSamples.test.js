import { it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import fs from 'node:fs'
import request from 'supertest'
import { seedSamples, runSampleSeed } from '../src/seed/seedSamples.js'
import { Listing } from '../src/listings/listingModel.js'
import { User } from '../src/auth/userModel.js'
import { CATEGORIES, CONDITIONS, PRICE_MAX } from '../src/listings/listingRules.js'
import { createFakeStorage } from '../src/storage/fakeStorage.js'
import { makeTestApp, JPEG, ANSWER, fp } from './helpers/testApp.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)

it('has 15 valid samples with their photos', () => {
  const samples = JSON.parse(fs.readFileSync(new URL('../seed/samples.json', import.meta.url), 'utf8'))
  expect(samples).toHaveLength(15)
  for (const s of samples) {
    expect(CATEGORIES).toContain(s.category); expect(CONDITIONS).toContain(s.condition)
    expect(Number.isInteger(s.price) && s.price >= 0 && s.price <= PRICE_MAX).toBe(true)
    expect(s.title.length).toBeGreaterThanOrEqual(1); expect(s.title.length).toBeLessThanOrEqual(80)
    expect(s.description.length).toBeGreaterThanOrEqual(1); expect(s.description.length).toBeLessThanOrEqual(1000)
    const bytes = fs.readFileSync(new URL(`../seed/photos/${s.file}`, import.meta.url))
    expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
  }
  const tables = samples.filter((s) => s.title.toLowerCase().includes('study table'))
  expect(tables).toHaveLength(3); expect(tables.every((s) => s.category === 'Furniture')).toBe(true)
})
it('adds the sample listings once', async () => {
  const storage = createFakeStorage()
  expect(await seedSamples({ storage, now: Date.now })).toEqual({ created: 15, existing: 0 })
  expect(await seedSamples({ storage, now: Date.now })).toEqual({ created: 0, existing: 15 })
  expect(storage.uploads).toHaveLength(15); expect(await Listing.countDocuments()).toBe(15)
  const seller = await User.findOne({ email: 'samples@snapsell.invalid' }).lean(); expect(seller).toMatchObject({ name: 'SnapSell Samples', isGuest: false })
  const one = await Listing.findOne({ title: 'Wooden study table' }).lean()
  expect(one.nameWords).toEqual(expect.arrayContaining(['wooden', 'study', 'table'])); expect(one.aiSuggestion.answer).toBeNull()
})
it('keeps going when a photo upload fails', async () => {
  const storage = createFakeStorage(); storage.failNextUpload(); const logs = []
  await runSampleSeed({ storage, now: Date.now, log: (l) => logs.push(l) })
  expect(logs).toEqual([JSON.stringify({ event: 'samples_seeded', created: 14 })])
  await runSampleSeed({ storage, now: Date.now, log: (l) => logs.push(l) })
  expect(logs[1]).toBe(JSON.stringify({ event: 'samples_seeded', created: 1 }))
  expect(await Listing.countDocuments()).toBe(15)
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
