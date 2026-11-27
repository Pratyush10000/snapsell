import { it, expect, beforeAll, afterEach, afterAll } from 'vitest'
import mongoose from 'mongoose'
import { PhotoAnalysis } from '../src/photos/photoAnalysisModel.js'
import { checkLimits, DAY_MS } from '../src/photos/limits.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
const now = Date.UTC(2026, 10, 27, 6)
const id = () => new mongoose.Types.ObjectId()
const seed = (seller, count, triedAt = new Date(now - 1000)) => PhotoAnalysis.insertMany(
  Array.from({ length: count }, (_, i) => ({ seller, fingerprint: `${seller}${String(i).padStart(40, '0')}`, status: 'done', triedAt })))
const limits = (sellerId, extra = {}) => checkLimits({ sellerId, ownerUserId: '', now, sellerDailyPhotos: 10, appDailyPhotos: 60, ...extra })

it('allows a seller under the limit', async () => { const s = id(); await seed(s, 9); expect(await limits(s)).toEqual({ ok: true }) })
it('stops a seller at the limit', async () => { const s = id(); await seed(s, 10); expect(await limits(s)).toEqual({ ok: false, reason: 'seller' }) })
it('ignores tries older than 24 hours', async () => {
  const s = id(); await seed(s, 10, new Date(now - DAY_MS - 1)); expect(await limits(s)).toEqual({ ok: true })
})
it('stops everyone at the app-wide limit', async () => {
  await seed(id(), 3); expect(await limits(id(), { appDailyPhotos: 3 })).toEqual({ ok: false, reason: 'app' })
})
it('counts every try of a retried photo, for the seller and for the app', async () => {
  const s = id(); await PhotoAnalysis.create({ seller: s, fingerprint: 'b'.repeat(64), status: 'failed', triedAt: new Date(now - 1000), tries: 3 })
  expect(await limits(s, { sellerDailyPhotos: 3 })).toEqual({ ok: false, reason: 'seller' })
  expect(await limits(id(), { appDailyPhotos: 3 })).toEqual({ ok: false, reason: 'app' })
})
it('never stops the owner, and the owner does not use up the app-wide limit', async () => {
  const owner = id(); await seed(owner, 50)
  expect(await limits(owner, { ownerUserId: String(owner), appDailyPhotos: 3 })).toEqual({ ok: true })
  expect(await limits(id(), { ownerUserId: String(owner), appDailyPhotos: 3 })).toEqual({ ok: true })
})
it('saves a failed read with no photo, no answer and no provider', async () => {
  const saved = await PhotoAnalysis.create({ seller: id(), fingerprint: 'a'.repeat(64), status: 'failed', triedAt: new Date(now), photo: null, answer: null, provider: null })
  expect(saved.provider).toBeNull()
  expect(saved.answer).toBeNull()
  expect(saved.photo).toBeNull()
})
