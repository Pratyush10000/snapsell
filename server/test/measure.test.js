import { it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { scoreCategories, scoreItemCounts, fieldsKept } from '../src/measure/score.js'
import { CATEGORIES } from '../src/listings/listingRules.js'

const root = new URL('../../', import.meta.url)
const answers = JSON.parse(readFileSync(new URL('measure/answers.json', root)))

it('scores categories', () => {
  expect(scoreCategories([{ expected: 'Furniture', actual: 'Furniture' }, { expected: 'Electronics', actual: 'Other' }, { expected: 'Other', actual: 'Other' }]))
    .toEqual({ total: 3, correct: 2, percent: 67 })
})
it('counts a failed answer as wrong', () => {
  expect(scoreCategories([{ expected: 'Furniture', actual: '' }, { expected: 'Furniture', actual: null }])).toEqual({ total: 2, correct: 0, percent: 0 })
  expect(scoreItemCounts([{ expected: 4, actual: null }])).toEqual({ total: 1, exact: 0, withinOne: 0, averageMiss: 4 })
})
it('scores item counts exactly and within one', () => {
  expect(scoreItemCounts([{ expected: 4, actual: 4 }, { expected: 5, actual: 4 }, { expected: 6, actual: 3 }]))
    .toEqual({ total: 3, exact: 1, withinOne: 2, averageMiss: 1.3 })
})
it('gives zeros for nothing', () => {
  expect(scoreCategories([])).toEqual({ total: 0, correct: 0, percent: 0 })
  expect(scoreItemCounts([])).toEqual({ total: 0, exact: 0, withinOne: 0, averageMiss: 0 })
  expect(fieldsKept([]).overall).toEqual({ filled: 0, kept: 0, percent: 0 })
})
it('fields kept ignores listings the AI never read', () => {
  const ai = (blankFields, changedFields) => ({ aiSuggestion: { provider: 'gemini', blankFields, changedFields } })
  const result = fieldsKept([ai([], []), ai([], ['title', 'price']), ai(['price'], ['title']), { aiSuggestion: { provider: null, blankFields: [], changedFields: ['title'] } }])
  expect(result.fields.find((f) => f.field === 'title')).toEqual({ field: 'title', filled: 3, kept: 1, percent: 33 })
  expect(result.fields.find((f) => f.field === 'price')).toEqual({ field: 'price', filled: 2, kept: 1, percent: 50 })
  expect(result.overall).toEqual({ filled: 14, kept: 11, percent: 79 })
})
it('every listed photo exists and is a JPEG, with a valid answer', () => {
  const one = answers.filter((a) => a.kind === 'one'); const many = answers.filter((a) => a.kind === 'many')
  expect(one.length).toBeGreaterThanOrEqual(40); expect(many.length).toBeGreaterThanOrEqual(6)
  for (const a of answers) {
    const path = new URL(a.file, root); expect(existsSync(path), a.file).toBe(true)
    expect([...readFileSync(path).subarray(0, 3)], a.file).toEqual([0xff, 0xd8, 0xff])
    expect(a.sourcePage, a.file).toMatch(/^https:\/\/commons\.wikimedia\.org\//); expect(['CC0', 'Public domain'], a.file).toContain(a.license)
    if (a.kind === 'one') expect(CATEGORIES, a.file).toContain(a.category)
    else expect(Number.isInteger(a.items) && a.items >= 2 && a.items <= 10, a.file).toBe(true)
  }
})
