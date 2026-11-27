import { it, expect } from 'vitest'
import { wordsOf, cleanSearchWords } from '../src/search/words.js'

it('lowercases, splits on anything that is not a letter, mark or digit, and drops repeats', () =>
  expect(wordsOf('Wooden STUDY-table, wooden!')).toEqual(['wooden', 'study', 'table']))
it('drops little words and single letters but keeps numbers', () =>
  expect(wordsOf('I want a table for my kid, size 5 x 3')).toEqual(['table', 'kid', 'size', '5', '3']))
it('turns plurals into singulars with the three rules', () =>
  expect(wordsOf('batteries glasses watches dishes boxes tables shoes')).toEqual(['battery', 'glass', 'watch', 'dish', 'box', 'table', 'shoe']))
it('keeps words that only look plural', () => expect(wordsOf('bus glass tennis gas')).toEqual(['bus', 'glass', 'tennis', 'gas']))
it('drops a word that becomes a little word after the plural rule', () => expect(wordsOf('needs repair items')).toEqual(['repair']))
it('keeps Hindi words whole', () => expect(wordsOf('कुर्सी और मेज़')).toEqual(['कुर्सी', 'और', 'मेज़']))
it('gives no words for empty, odd or non-text input', () => {
  for (const value of ['', '!!! 😀', null, undefined, 42, ['table']]) expect(wordsOf(value)).toEqual([])
})
it('cleans the AI search words', () =>
  expect(cleanSearchWords(['Desk', ' writing table ', 'desk', '', 42, 'x'.repeat(41), 'almirah'])).toEqual(['desk', 'writing table', 'almirah']))
it('keeps at most 10 AI search words', () =>
  expect(cleanSearchWords(Array.from({ length: 12 }, (_, i) => `word${i}`))).toEqual(Array.from({ length: 10 }, (_, i) => `word${i}`)))
it('gives no AI search words for anything that is not a list', () => {
  for (const value of [undefined, null, 'desk', { desk: 1 }]) expect(cleanSearchWords(value)).toEqual([])
})
it('drops "condition", "like" and "brand" as little words', () =>
  expect(wordsOf('Brand new phone, like new condition')).toEqual(['new', 'phone']))
