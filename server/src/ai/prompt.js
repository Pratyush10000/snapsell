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

export const MAX_ITEMS = 10

export const MANY_PROMPT = `You are helping someone in India sell used items on SnapSell, a second-hand marketplace.
Find each separate item in this photo that someone could sell, up to ${MAX_ITEMS} items.
Skip people, pets, documents, money, and parts of the room such as walls, floors, windows and doors.
If several copies of the same thing are kept together, such as a stack of books, count them as one item.
Reply with JSON only: an object with one field, items, which is a list. Each item has exactly these fields:
- box_2d: the item's box in the photo as [ymin, xmin, ymax, xmax], whole numbers normalized to 0-1000.
- title: a short title, at most 80 characters.
- description: 1 to 3 plain sentences a buyer would find useful, at most 300 characters. Do not mention people, faces or documents.
- category: one of: ${CATEGORIES.join(', ')}.
- condition: one of: ${CONDITIONS.join(', ')}.
- price: a fair second-hand price in Indian rupees for this item alone, for the Indian market, as a whole number with no currency sign.
- searchWords: 3 to 6 short words or phrases a buyer in India might type to find this item, including common Indian English or Hindi names written in English letters. Lowercase.`

const BOX_JSON_SCHEMA = { type: 'array', items: { type: 'integer', minimum: 0, maximum: 1000 }, minItems: 4, maxItems: 4 }

export const MANY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      maxItems: MAX_ITEMS,
      items: {
        type: 'object',
        properties: { box_2d: BOX_JSON_SCHEMA, ...ANSWER_JSON_SCHEMA.properties },
        required: ['box_2d', ...ANSWER_JSON_SCHEMA.required],
      },
    },
  },
  required: ['items'],
}

export function parseItemsAnswer(text) {
  const value = parseAnswer(text)
  return value && Array.isArray(value.items) ? value : null
}

export const ONE_ITEM = { name: 'one', prompt: PHOTO_PROMPT, schema: ANSWER_JSON_SCHEMA, parse: parseAnswer, groqMaxTokens: 600 }
export const MANY_ITEMS = { name: 'many', prompt: MANY_PROMPT, schema: MANY_JSON_SCHEMA, parse: parseItemsAnswer, groqMaxTokens: 2500 }
