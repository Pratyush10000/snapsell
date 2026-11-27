import { wordsOf } from './words.js'
import { Listing } from '../listings/listingModel.js'

export function listingWords({ title, description, category, condition, aiWords = [] }) {
  const nameWords = wordsOf([title, category, ...aiWords].join(' '))
  const words = [...new Set([...nameWords, ...wordsOf([description, condition].join(' '))])]
  return { words, nameWords }
}

export async function fillMissingWords() {
  const old = await Listing.find({ $or: [{ words: { $exists: false } }, { words: { $size: 0 } }] }).lean()
  for (const { _id, title, description, category, condition } of old) {
    await Listing.updateOne({ _id }, { $set: listingWords({ title, description, category, condition }) })
  }
  return old.length
}
