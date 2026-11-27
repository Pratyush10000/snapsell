import { PRICE_MAX } from '../listings/listingRules.js'
import { wordsOf } from './words.js'

export const MAX_QUERY_LENGTH = 100
export const MAX_SEARCH_WORDS = 8

const PRICE_PHRASE =
  /\b(?:not more than|less than|lower than|up to|upto|under|below|within|maximum|max|budget)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?)?\s*(?:rs\.?|rupees|inr|\/-)?(?![\p{L}\p{N}])/gu
const CHEAP_PHRASE = /\b(?:low price|lowest price|low cost|low budget)\b/g
const CHEAP_WORD = /\b(?:cheapest|cheaper|cheap|affordable|sasta|budget)\b/g

function amountOf(number, unit) {
  const base = parseFloat(number.replace(/,/g, ''))
  let product = base
  if (unit === 'k' || unit === 'thousand') product = base * 1000
  else if (unit) product = base * 100000
  return Math.floor(product + 1e-6)
}

export function parseQuery(q) {
  const text = (typeof q === 'string' ? q : '').slice(0, MAX_QUERY_LENGTH).toLowerCase()
  const amounts = []
  let rest = text.replace(PRICE_PHRASE, (_match, number, unit) => {
    const amount = amountOf(number, unit)
    if (amount >= 0 && amount <= PRICE_MAX) amounts.push(amount)
    return ' '
  })
  const before = rest
  rest = rest.replace(CHEAP_PHRASE, ' ').replace(CHEAP_WORD, ' ')
  return {
    words: wordsOf(rest).slice(0, MAX_SEARCH_WORDS),
    maxPrice: amounts.length ? Math.min(...amounts) : null,
    cheapestFirst: rest !== before,
  }
}
