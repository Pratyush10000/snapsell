import { it, expect } from 'vitest'
import { PHOTO_PROMPT, ANSWER_JSON_SCHEMA } from '../src/ai/prompt.js'

it('asks the AI for search words', () => {
  expect(PHOTO_PROMPT).toContain('- searchWords: 5 to 10 short words or phrases a buyer in India might type to find this item, such as other names for it, including common Indian English or Hindi names written in English letters (for example almirah for wardrobe, desk for study table). Lowercase.')
  expect(ANSWER_JSON_SCHEMA.properties.searchWords).toEqual({ type: 'array', items: { type: 'string' } })
  expect(ANSWER_JSON_SCHEMA.required).toEqual(['title', 'description', 'category', 'condition', 'price', 'searchWords'])
})
