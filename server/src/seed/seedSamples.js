import fs from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcrypt'
import { User } from '../auth/userModel.js'
import { PhotoAnalysis } from '../photos/photoAnalysisModel.js'
import { Listing } from '../listings/listingModel.js'
import { listingWords } from '../search/listingWords.js'

const SAMPLES_EMAIL = 'samples@snapsell.invalid'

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

export async function seedSamples({ storage, now }) {
  const samples = JSON.parse(fs.readFileSync(new URL('../../seed/samples.json', import.meta.url), 'utf8'))
  const seller = await findOrCreateSeller()
  let created = 0
  let existing = 0
  for (const sample of samples) {
    const bytes = fs.readFileSync(new URL(`../../seed/photos/${sample.file}`, import.meta.url))
    const fingerprint = createHash('sha256').update(bytes).digest('hex')
    let record = await PhotoAnalysis.findOne({ seller: seller._id, fingerprint, mode: 'one' })
    if (!record || !record.photo) {
      let uploaded
      try {
        uploaded = await storage.upload(bytes)
      } catch {
        continue
      }
      const { publicId, version, width, height } = uploaded
      record = await PhotoAnalysis.findOneAndUpdate(
        { seller: seller._id, fingerprint, mode: 'one' },
        { $set: { status: 'done', triedAt: new Date(now()), photo: { publicId, version, width, height }, provider: null, answer: null, blankFields: [], searchWords: [] } },
        { upsert: true, returnDocument: 'after' },
      )
    }
    const live = await Listing.findOne({ analysis: record._id, item: null, deletedAt: null }).lean()
    if (live) {
      existing += 1
      continue
    }
    const { title, description, category, condition, price } = sample
    await Listing.create({
      title,
      description,
      category,
      condition,
      price,
      seller: seller._id,
      analysis: record._id,
      item: null,
      aiSuggestion: { answer: null, provider: null, blankFields: [], changedFields: [] },
      ...listingWords({ title, description, category, condition }),
    })
    created += 1
  }
  return { created, existing }
}

export async function runSampleSeed({ storage, now, log }) {
  try {
    const { created } = await seedSamples({ storage, now })
    if (created > 0) log(JSON.stringify({ event: 'samples_seeded', created }))
  } catch {
    log(JSON.stringify({ event: 'samples_seed_failed' }))
  }
}
