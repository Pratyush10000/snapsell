import { it, expect } from 'vitest'
import { PHOTO_PROMPT, ANSWER_JSON_SCHEMA, MANY_PROMPT, MANY_JSON_SCHEMA, MAX_ITEMS, ONE_ITEM, MANY_ITEMS } from '../src/ai/prompt.js'

it('asks the AI for search words', () => {
  expect(PHOTO_PROMPT).toContain('- searchWords: 5 to 10 short words or phrases a buyer in India might type to find this item, such as other names for it, including common Indian English or Hindi names written in English letters (for example almirah for wardrobe, desk for study table). Lowercase.')
  expect(ANSWER_JSON_SCHEMA.properties.searchWords).toEqual({ type: 'array', items: { type: 'string' } })
  expect(ANSWER_JSON_SCHEMA.required).toEqual(['title', 'description', 'category', 'condition', 'price', 'searchWords'])
})

it('asks for every item in the photo with its box, up to 10', () => {
  expect(MAX_ITEMS).toBe(10)
  for (const line of [
    'Find each separate item in this photo that someone could sell, up to 10 items.',
    'Skip people, pets, documents, money, and parts of the room such as walls, floors, windows and doors.',
    'If several copies of the same thing are kept together, such as a stack of books, count them as one item.',
    'Reply with JSON only: an object with one field, items, which is a list. Each item has exactly these fields:',
    "- box_2d: the item's box in the photo as [ymin, xmin, ymax, xmax], whole numbers normalized to 0-1000.",
    '- description: 1 to 3 plain sentences a buyer would find useful, at most 300 characters. Do not mention people, faces or documents.',
  ]) expect(MANY_PROMPT).toContain(line)
})
it('limits the several-items answer to 10 items with a 4-number box', () => {
  const list = MANY_JSON_SCHEMA.properties.items
  expect(list.maxItems).toBe(10)
  expect(list.items.properties.box_2d).toEqual({ type: 'array', items: { type: 'integer', minimum: 0, maximum: 1000 }, minItems: 4, maxItems: 4 })
  expect(list.items.properties.price).toEqual(ANSWER_JSON_SCHEMA.properties.price)
  expect(list.items.required).toEqual(['box_2d', 'title', 'description', 'category', 'condition', 'price', 'searchWords'])
  expect(MANY_JSON_SCHEMA.required).toEqual(['items'])
})
it('each job has its prompt, schema, reply check and Groq token limit', () => {
  expect(ONE_ITEM).toMatchObject({ name: 'one', prompt: PHOTO_PROMPT, schema: ANSWER_JSON_SCHEMA, groqMaxTokens: 600 })
  expect(MANY_ITEMS).toMatchObject({ name: 'many', prompt: MANY_PROMPT, schema: MANY_JSON_SCHEMA, groqMaxTokens: 2500 })
  expect(ONE_ITEM.parse('{"title":"t"}')).toEqual({ title: 't' }); expect(ONE_ITEM.parse('[1]')).toBeNull()
  expect(MANY_ITEMS.parse('{"items":[]}')).toEqual({ items: [] })
  for (const text of ['{"title":"t"}', '{"items":{}}', '[]', 'not json', '']) expect(MANY_ITEMS.parse(text)).toBeNull()
})
