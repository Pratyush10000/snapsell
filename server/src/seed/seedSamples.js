import fs from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcrypt'
import { User } from '../auth/userModel.js'
import { PhotoAnalysis } from '../photos/photoAnalysisModel.js'
import { Listing } from '../listings/listingModel.js'
import { FIELDS } from '../listings/listingRules.js'
import { listingWords } from '../search/listingWords.js'

export const SAMPLES_EMAIL = 'samples@snapsell.invalid'
const KEPT_IN_STEP = ['title', 'description', 'category', 'condition', 'price', 'words', 'nameWords']

function readSamples() {
  return JSON.parse(fs.readFileSync(new URL('../../seed/samples.json', import.meta.url), 'utf8'))
}

async function findOrCreateSeller() {
  const found = await User.findOne({ email: SAMPLES_EMAIL })
  if (found) return found
  const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10)
  try {
    return await User.create({ name: 'SnapSell Samples', email: SAMPLES_EMAIL, passwordHash, isAdult: true, isGuest: false })
  } catch (err) {
    if (err.code !== 11000) throw err
    return User.findOne({ email: SAMPLES_EMAIL })
  }
}

function fieldsOf({ title, description, category, condition, price, searchWords }) {
  return { title, description, category, condition, price, ...listingWords({ title, description, category, condition, aiWords: searchWords }) }
}

function inStep(listing, fields) {
  return KEPT_IN_STEP.every((name) => JSON.stringify(listing[name]) === JSON.stringify(fields[name]))
}

export async function seedSamples({ storage, now, samples = readSamples() }) {
  const seller = await findOrCreateSeller()
  let created = 0
  let updated = 0
  let existing = 0
  let skipped = 0
  for (const sample of samples) {
    const bytes = fs.readFileSync(new URL(`../../seed/photos/${sample.file}`, import.meta.url))
    const fingerprint = createHash('sha256').update(bytes).digest('hex')
    let record = await PhotoAnalysis.findOne({ seller: seller._id, fingerprint, mode: 'one' })
    if (!record || !record.photo) {
      let uploaded
      try {
        uploaded = await storage.upload(bytes)
      } catch {
        skipped += 1
        continue
      }
      const { publicId, version, width, height } = uploaded
      record = await PhotoAnalysis.findOneAndUpdate(
        { seller: seller._id, fingerprint, mode: 'one' },
        { $set: { status: 'done', triedAt: new Date(now()), tries: 0, photo: { publicId, version, width, height }, provider: null, answer: null, blankFields: FIELDS, searchWords: [] } },
        { upsert: true, returnDocument: 'after' },
      )
    }
    const fields = fieldsOf(sample)
    const live = await Listing.findOne({ analysis: record._id, item: null, deletedAt: null }).lean()
    if (live) {
      if (inStep(live, fields)) {
        existing += 1
      } else {
        await Listing.updateOne({ _id: live._id }, { $set: fields })
        updated += 1
      }
      continue
    }
    await Listing.create({
      ...fields,
      seller: seller._id,
      analysis: record._id,
      item: null,
      aiSuggestion: { answer: null, provider: null, blankFields: FIELDS, changedFields: [] },
    })
    created += 1
  }
  return { created, updated, existing, skipped }
}

export async function runSampleSeed({ storage, now, log }) {
  try {
    const { created, updated, skipped } = await seedSamples({ storage, now })
    if (created + updated > 0) log(JSON.stringify({ event: 'samples_seeded', created, updated }))
    if (skipped > 0) log(JSON.stringify({ event: 'samples_upload_failed', count: skipped }))
  } catch {
    log(JSON.stringify({ event: 'samples_seed_failed' }))
  }
}
