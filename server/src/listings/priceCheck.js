import mongoose from 'mongoose'
import { Listing } from './listingModel.js'
import { wordsOf } from '../search/words.js'
import { listingWords } from '../search/listingWords.js'
import { CATEGORIES, keepsAiWords } from './listingRules.js'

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

export async function findSimilarPrices({ category, keyWords, titleKeyWords, excludeListingId = null, excludeSellerId }) {
  if (!keyWords || keyWords.length === 0 || !titleKeyWords || titleKeyWords.length === 0) return []
  const match = { deletedAt: null, category, words: { $in: keyWords }, nameWords: { $in: titleKeyWords } }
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

export async function priceReference({ category, keyWords, titleKeyWords, excludeListingId = null, excludeSellerId, estimate }) {
  const cleanEstimate = Number.isInteger(estimate) && estimate >= 0 ? estimate : null
  const similar = summarizePrices(await findSimilarPrices({ category, keyWords, titleKeyWords, excludeListingId, excludeSellerId }))
  return { similar, estimate: cleanEstimate, bands: priceBands(similar ? similar.middle : cleanEstimate) }
}

export async function listingPriceCheck(listing) {
  const estimate = listing.aiSuggestion?.answer?.price
  const sellerId = listing.populated('seller') ?? listing.seller?._id ?? listing.seller
  const { similar, estimate: cleanEstimate, bands } = await priceReference({
    category: listing.category,
    keyWords: keyWordsOf(listing),
    titleKeyWords: keyWordsOf({ nameWords: wordsOf(listing.title), category: listing.category }),
    excludeListingId: listing._id,
    excludeSellerId: sellerId,
    estimate,
  })
  const label = priceLabel(listing.price, bands)
  if (!label) return null
  if (similar) return { label, basis: 'listings', count: similar.count, low: similar.low, middle: similar.middle, high: similar.high }
  return { label, basis: 'ai', estimate: cleanEstimate }
}

export async function draftPriceCheck({ record, item, title, category, sellerId }) {
  const source = record.mode === 'many' ? record.items[item] : record
  const aiWords = keepsAiWords({ blankFields: source.blankFields ?? [], aiCategory: source.answer?.category, category }) ? source.searchWords ?? [] : []
  const cutTitle = title.slice(0, 80)
  const known = CATEGORIES.includes(category)
  const keyWords = known
    ? keyWordsOf({ nameWords: listingWords({ title: cutTitle, description: '', category, condition: '', aiWords }).nameWords, category })
    : []
  const titleKeyWords = known ? keyWordsOf({ nameWords: wordsOf(cutTitle), category }) : []
  return priceReference({ category, keyWords, titleKeyWords, excludeSellerId: sellerId, estimate: source.answer?.price })
}
