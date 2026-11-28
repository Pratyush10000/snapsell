import mongoose from 'mongoose'

const aiSuggestionSchema = new mongoose.Schema(
  {
    answer: { type: Object, default: null },
    provider: { type: String, default: null },
    blankFields: { type: [String], default: [] },
    changedFields: { type: [String], default: [] },
  },
  { _id: false },
)

const listingSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, required: true },
    condition: { type: String, required: true },
    price: { type: Number, required: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    analysis: { type: mongoose.Schema.Types.ObjectId, ref: 'PhotoAnalysis', required: true },
    item: { type: Number, default: null },
    photoBox: { type: [Number], default: null },
    aiSuggestion: { type: aiSuggestionSchema, required: true },
    cleanBackground: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    words: { type: [String] },
    nameWords: { type: [String] },
  },
  { timestamps: true },
)

listingSchema.index({ deletedAt: 1, createdAt: -1 })
listingSchema.index({ words: 1 })
listingSchema.index(
  { analysis: 1, item: 1 },
  { unique: true, partialFilterExpression: { deletedAt: { $type: 'null' } } },
)

export const Listing = mongoose.model('Listing', listingSchema)
