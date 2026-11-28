import { it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { scoreCategories, scoreCategoriesFair, scoreItemCounts, fieldsKept } from '../src/measure/score.js'
import { buildResults } from '../src/measure/report.js'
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
it('fair score accepts an alsoAccepted answer', () => {
  expect(scoreCategoriesFair([
    { expected: 'Furniture', actual: 'Electronics', alsoAccepted: ['Electronics'] },
    { expected: 'Furniture', actual: 'Furniture' },
    { expected: 'Other', actual: 'Toys & Baby', alsoAccepted: ['Clothing & Footwear'] },
  ])).toEqual({ total: 3, correct: 2, percent: 67 })
})
it('fair score still counts a blank as wrong', () => {
  expect(scoreCategoriesFair([{ expected: 'Furniture', actual: '', alsoAccepted: [''] }, { expected: 'Furniture', actual: null, alsoAccepted: ['Electronics'] }]))
    .toEqual({ total: 2, correct: 0, percent: 0 })
})
it('fair score gives zeros for nothing', () => {
  expect(scoreCategoriesFair([])).toEqual({ total: 0, correct: 0, percent: 0 })
})
it('item scoring handles over-counting', () => {
  expect(scoreItemCounts([{ expected: 4, actual: 6 }, { expected: 4, actual: 5 }])).toEqual({ total: 2, exact: 0, withinOne: 1, averageMiss: 1.5 })
})
it('fields kept leaves out fake and hand-typed listings', () => {
  const ai = (provider) => ({ aiSuggestion: { provider, blankFields: [], changedFields: [] } })
  expect(fieldsKept([ai('fake'), ai('gemini'), ai('groq')]).fields.find((f) => f.field === 'title').filled).toBe(2)
})
it('builds the results text', () => {
  const rows = [
    { file: 'a.jpg', kind: 'one', expected: 'Furniture', alsoAccepted: ['Electronics'], actual: 'Electronics', provider: 'gemini', ms: 900 },
    { file: 'b.jpg', kind: 'many', expected: 4, alsoAccepted: undefined, actual: 3, provider: 'groq', ms: 1200 },
    { file: 'c.jpg', kind: 'one', expected: 'Other', actual: null, provider: 'refused', ms: 50 },
  ]
  const text = buildResults(rows, { date: '2026-11-28', geminiModel: 'g-model', groqModel: 'q-model', stoppedEarly: false })
  expect(text).toContain('Category (strict): 0 of 2 right (0%)')
  expect(text).toContain('Category (fair: 7 photos that fit two categories accept either): 1 of 2 right (50%)')
  expect(text).toContain('Answered by: Gemini 1, Groq 1; refused 1; no answer 0')
  expect(text).toContain('Gemini: category 0 of 1 (0%), fair 1 of 1 (100%)')
  expect(text).toContain('Groq: items 0 of 1 exact, 1 within one')
  expect(text).toContain('## One-item photos')
  expect(text).toContain('## Several-items photos')
  expect(text).toContain('| a.jpg | Furniture | Electronics | gemini | 900 |')
  expect(text).toContain('| c.jpg | Other | none | refused | 50 |')
  expect(text).not.toContain('Stopped early')
  expect(buildResults(rows, { date: 'd', geminiModel: '', groqModel: 'q', stoppedEarly: true })).toContain('Stopped early: 3 photos in a row got no answer.')
})
it('every listed photo exists and is a JPEG, with a valid answer', () => {
  const one = answers.filter((a) => a.kind === 'one'); const many = answers.filter((a) => a.kind === 'many')
  expect(one.length).toBeGreaterThanOrEqual(40); expect(many.length).toBeGreaterThanOrEqual(6)
  expect(new Set(answers.map((a) => a.file)).size).toBe(answers.length)
  for (const a of answers) {
    if (a.alsoAccepted !== undefined) {
      expect(a.kind, a.file).toBe('one')
      expect(Array.isArray(a.alsoAccepted) && a.alsoAccepted.length > 0, a.file).toBe(true)
      for (const c of a.alsoAccepted) expect(CATEGORIES, a.file).toContain(c)
      expect(a.alsoAccepted, a.file).not.toContain(a.category)
    }
    const path = new URL(a.file, root); expect(existsSync(path), a.file).toBe(true)
    expect([...readFileSync(path).subarray(0, 3)], a.file).toEqual([0xff, 0xd8, 0xff])
    expect(a.sourcePage, a.file).toMatch(/^https:\/\/commons\.wikimedia\.org\//); expect(['CC0', 'Public domain'], a.file).toContain(a.license)
    if (a.kind === 'one') expect(CATEGORIES, a.file).toContain(a.category)
    else expect(Number.isInteger(a.items) && a.items >= 2 && a.items <= 10, a.file).toBe(true)
  }
})
