import { it, expect } from 'vitest'
import { parseQuery } from '../src/search/parseQuery.js'

it('understands "cheap" and the item words', () =>
  expect(parseQuery('cheap study table')).toEqual({ words: ['study', 'table'], maxPrice: null, cheapestFirst: true }))
it.each([
  ['chair under 1000', ['chair'], 1000],
  ['bike under 2 lacs', ['bike'], 200000],
  ['sofa under 50 thousand', ['sofa'], 50000],
  ['phone under 15000rs', ['phone'], 15000],
  ['tv under 20k rs', ['tv'], 20000],
  ['chair under 2.3 lakh', ['chair'], 230000],
  ['fridge under 4.35 lakh', ['fridge'], 435000],
  ['phone below 15k', ['phone'], 15000],
  ['bike under 1 lakh', ['bike'], 100000],
  ['sofa less than ₹2,000', ['sofa'], 2000],
  ['table upto rs. 2500', ['table'], 2500],
  ['table up to 2.5k', ['table'], 2500],
  ['table max 3000/-', ['table'], 3000],
  ['lamp maximum 800', ['lamp'], 800],
  ['desk within 1500 rupees', ['desk'], 1500],
  ['cot not more than 4000', ['cot'], 4000],
])('reads the price limit in "%s"', (text, words, maxPrice) =>
  expect(parseQuery(text)).toEqual({ words, maxPrice, cheapestFirst: false }))
it('treats "budget" with an amount as a limit and without one as cheap', () => {
  expect(parseQuery('budget 500')).toEqual({ words: [], maxPrice: 500, cheapestFirst: false })
  expect(parseQuery('budget table')).toEqual({ words: ['table'], maxPrice: null, cheapestFirst: true })
})
it('understands the other cheap words', () => {
  expect(parseQuery('lowest price cycle')).toEqual({ words: ['cycle'], maxPrice: null, cheapestFirst: true })
  expect(parseQuery('sasta phone')).toEqual({ words: ['phone'], maxPrice: null, cheapestFirst: true })
})
it('keeps a number without a price word as a word', () =>
  expect(parseQuery('iphone 12')).toEqual({ words: ['iphone', '12'], maxPrice: null, cheapestFirst: false }))
it('uses the smallest of two limits', () => expect(parseQuery('table under 5000 under 3000').maxPrice).toBe(3000))
it('drops a price phrase whose amount is too big', () =>
  expect(parseQuery('car under 20 lakh')).toEqual({ words: ['car'], maxPrice: null, cheapestFirst: false }))
it('keeps a price word that has no amount after it', () =>
  expect(parseQuery('under bed storage')).toEqual({ words: ['under', 'bed', 'storage'], maxPrice: null, cheapestFirst: false }))
it('does not care about capital letters', () =>
  expect(parseQuery('CHEAP Study TABLES Under 2K')).toEqual({ words: ['study', 'table'], maxPrice: 2000, cheapestFirst: true }))
it('gives nothing for little words, punctuation, emoji or non-text', () => {
  for (const value of ['the !!! 😀', '', undefined, ['a', 'b'], { $ne: 1 }]) {
    expect(parseQuery(value)).toEqual({ words: [], maxPrice: null, cheapestFirst: false })
  }
})
it('reads only the first 100 characters and keeps at most 8 words', () => {
  expect(parseQuery('chair ' + 'x'.repeat(200)).words).toEqual(['chair', 'x'.repeat(94)])
  expect(parseQuery('one two three four five six seven eight nine ten').words)
    .toEqual(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'])
})
