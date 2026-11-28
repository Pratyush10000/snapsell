import mongoose from 'mongoose'

const photoSchema = new mongoose.Schema(
  { publicId: { type: String, required: true }, version: { type: Number, required: true }, width: Number, height: Number },
  { _id: false },
)

const answerSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    category: String,
    condition: String,
    price: Number,
  },
  { _id: false },
)

const itemSchema = new mongoose.Schema(
  {
    answer: { type: answerSchema, default: null },
    blankFields: { type: [String], default: [] },
    searchWords: { type: [String], default: [] },
    box: { type: [Number], default: null },
  },
  { _id: false },
)

const photoAnalysisSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    fingerprint: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
    status: { type: String, enum: ['reading', 'done', 'failed', 'refused'], required: true },
    triedAt: { type: Date, required: true },
    tries: { type: Number, default: 1 },
    photo: { type: photoSchema, default: null },
    answer: { type: answerSchema, default: null },
    cleanedAt: { type: Date, default: null },
    cleanups: { type: Number, default: 0 },
    lastCleanedAt: { type: Date, default: null },
    searchWords: { type: [String], default: [] },
    blankFields: { type: [String], default: [] },
    mode: { type: String, enum: ['one', 'many'], default: 'one' },
    items: { type: [itemSchema], default: [] },
    provider: { type: String, enum: ['gemini', 'groq', 'fake', null], default: null },
  },
  { timestamps: true },
)

photoAnalysisSchema.index({ seller: 1, fingerprint: 1, mode: 1 }, { unique: true })
photoAnalysisSchema.index({ triedAt: 1 })
photoAnalysisSchema.index({ lastCleanedAt: 1 })

export const PhotoAnalysis = mongoose.model('PhotoAnalysis', photoAnalysisSchema)

export async function fillMissingModes() {
  const ids = await PhotoAnalysis.distinct('_id', { mode: { $exists: false } })
  let filled = 0
  for (const _id of ids) {
    try {
      const result = await PhotoAnalysis.updateOne({ _id }, { $set: { mode: 'one' } })
      filled += result.modifiedCount
    } catch (err) {
      if (err.code !== 11000) throw err
    }
  }
  return filled
}
