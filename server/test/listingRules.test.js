import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { CATEGORIES, CONDITIONS, checkAiAnswer, validatePostedFields, changedFields } from '../src/listings/listingRules.js'
import { createApp } from '../src/app.js'
import { testConfig } from './helpers/testConfig.js'

const good = { title: 'Wooden study table', description: 'Solid wood, 2 drawers.', category: 'Furniture', condition: 'Good', price: 1500 }

describe('checkAiAnswer', () => {
  it('keeps a valid answer', () => expect(checkAiAnswer(good)).toEqual({ fields: good, blankFields: [] }))
  it.each([
    ['category', { category: 'Gadgets' }], ['condition', { condition: 'Mint' }],
    ['price', { price: 1500.5 }], ['price', { price: -1 }], ['price', { price: '1500' }], ['price', { price: 1000001 }],
    ['title', { title: '' }], ['title', { title: 'x'.repeat(81) }], ['description', { description: 'x'.repeat(1001) }],
  ])('blanks an invalid %s', (field, patch) => {
    const { fields, blankFields } = checkAiAnswer({ ...good, ...patch })
    expect(blankFields).toEqual([field]); expect(fields[field]).toBe(field === 'price' ? null : '')
  })
  it('accepts a price of 0', () => expect(checkAiAnswer({ ...good, price: 0 }).blankFields).toEqual([]))
  it('blanks everything for garbage', () =>
    expect(checkAiAnswer('garbage').blankFields).toEqual(['title', 'description', 'category', 'condition', 'price']))
})
describe('validatePostedFields', () => {
  it('accepts valid fields', () => expect(validatePostedFields(good)).toEqual({ ok: true, fields: good }))
  it('names each problem', () => {
    const r = validatePostedFields({ ...good, category: 'Gadgets', price: undefined })
    expect(r.ok).toBe(false)
    expect(r.errors).toEqual({ category: 'Please pick a category.', price: 'Please enter a price in whole rupees (0 to 10,00,000).' })
  })
})
describe('changedFields', () => {
  it('ignores spaces and counts only AI-filled fields', () => {
    expect(changedFields(good, [], { ...good, title: ' Wooden study table ' })).toEqual([])
    expect(changedFields(good, [], { ...good, title: 'Teak study table', price: 1200 })).toEqual(['title', 'price'])
    expect(changedFields({ ...good, description: '' }, ['description'], { ...good, description: 'New' })).toEqual([])
  })
})
it('serves the fixed lists', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/lists')
  expect(res.body).toEqual({ categories: CATEGORIES, conditions: CONDITIONS })
  expect(CATEGORIES).toHaveLength(10); expect(CONDITIONS).toEqual(['New', 'Like new', 'Good', 'Fair', 'Needs repair'])
})
