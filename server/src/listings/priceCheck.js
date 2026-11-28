import mongoose from 'mongoose'
import { Listing } from './listingModel.js'
import { wordsOf } from '../search/words.js'
import { listingWords } from '../search/listingWords.js'
import { CATEGORIES } from './listingRules.js'

const MIN_PRICES = 3
const TRIM_AT = 5
const MAX_SIMILAR = 10

export function keyWordsOf({ nameWords, category }) {
  const categoryWords = new Set(wordsOf(category))
  return (nameWords || []).filter((word) => !categoryWords.has(word))
}

export function summarizePrices(prices) {
  if (!Array.isArray(prices) || prices.length < MIN_PRICES) return null
  const sorted = [...prices].sort((a, b) => a - b)
  const half = sorted.length >> 1
  const middle = sorted.length % 2 ? sorted[half] : Math.round((sorted[half - 1] + sorted[half]) / 2)
  const range = sorted.length >= TRIM_AT ? sorted.slice(1, -1) : sorted
  return { count: sorted.length, low: range[0], middle, high: range[range.length - 1] }
}

export function priceBands(reference) {
  if (!Number.isFinite(reference) || reference <= 0) return null
  return { goodAtMost: Math.floor(0.8 * reference), aboveAtLeast: Math.ceil(1.25 * reference) }
}

export function priceLabel(price, bands) {
  if (!bands) return null
  if (price <= bands.goodAtMost) return 'Good price'
  if (price >= bands.aboveAtLeast) return 'Above usual'
  return 'Fair price'
}

const toObjectId = (id) => new mongoose.Types.ObjectId(String(id))

export async function findSimilarPrices({ category, keyWords, excludeListingId = null, excludeSellerId }) {
  if (!keyWords || keyWords.length === 0) return []
  const match = { deletedAt: null, category, words: { $in: keyWords } }
  if (mongoose.isValidObjectId(excludeSellerId)) match.seller = { $ne: toObjectId(excludeSellerId) }
  if (excludeListingId && mongoose.isValidObjectId(excludeListingId)) match._id = { $ne: toObjectId(excludeListingId) }
  const rows = await Listing.aggregate([
    { $match: match },
    { $addFields: { shared: { $size: { $setIntersection: [{ $ifNull: ['$nameWords', []] }, keyWords] } } } },
    { $match: { shared: { $gte: Math.min(2, keyWords.length) } } },
    { $sort: { shared: -1, createdAt: -1, _id: -1 } },
    { $limit: MAX_SIMILAR },
    { $project: { price: 1 } },
  ])
  return rows.map((row) => row.price)
}

export async function priceReference({ category, keyWords, excludeListingId = null, excludeSellerId, estimate }) {
  const cleanEstimate = Number.isInteger(estimate) && estimate >= 0 ? estimate : null
  const similar = summarizePrices(await findSimilarPrices({ category, keyWords, excludeListingId, excludeSellerId }))
  return { similar, estimate: cleanEstimate, bands: priceBands(similar ? similar.middle : cleanEstimate) }
}

export async function listingPriceCheck(listing) {
  const estimate = listing.aiSuggestion?.answer?.price
  const sellerId = listing.populated('seller') ?? listing.seller?._id ?? listing.seller
  const { similar, bands } = await priceReference({
    category: listing.category,
    keyWords: keyWordsOf(listing),
    excludeListingId: listing._id,
    excludeSellerId: sellerId,
    estimate,
  })
  const label = priceLabel(listing.price, bands)
  if (!label) return null
  if (similar) return { label, basis: 'listings', count: similar.count, low: similar.low, middle: similar.middle, high: similar.high }
  return { label, basis: 'ai', estimate }
}

export async function draftPriceCheck({ record, item, title, category, sellerId }) {
  const source = record.mode === 'many' ? record.items[item] : record
  const aiWords = !source.blankFields?.includes('category') && category === source.answer?.category ? source.searchWords ?? [] : []
  const keyWords = CATEGORIES.includes(category)
    ? keyWordsOf({
        nameWords: listingWords({ title: title.slice(0, 80), description: '', category, condition: '', aiWords }).nameWords,
        category,
      })
    : []
  return priceReference({ category, keyWords, excludeSellerId: sellerId, estimate: source.answer?.price })
}
