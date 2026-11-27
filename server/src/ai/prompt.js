import { CATEGORIES, CONDITIONS, PRICE_MAX } from '../listings/listingRules.js'

export const PHOTO_PROMPT = `You are helping someone in India sell a used item on SnapSell, a second-hand marketplace.
Look at the photo and describe the main item for a listing. Reply with JSON only, with exactly these fields:
- title: a short title, at most 80 characters.
- description: 2 to 4 plain sentences a buyer would find useful, at most 1000 characters. Do not mention people, faces or documents.
- category: one of: ${CATEGORIES.join(', ')}.
- condition: one of: ${CONDITIONS.join(', ')}.
- price: a fair second-hand price in Indian rupees for the Indian market, as a whole number with no currency sign.
- searchWords: 5 to 10 short words or phrases a buyer in India might type to find this item, such as other names for it, including common Indian English or Hindi names written in English letters (for example almirah for wardrobe, desk for study table). Lowercase.`

export const ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    category: { type: 'string', enum: CATEGORIES },
    condition: { type: 'string', enum: CONDITIONS },
    price: { type: 'integer', minimum: 0, maximum: PRICE_MAX },
    searchWords: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'description', 'category', 'condition', 'price', 'searchWords'],
}

export function parseAnswer(text) {
  try {
    const value = JSON.parse(text)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}
