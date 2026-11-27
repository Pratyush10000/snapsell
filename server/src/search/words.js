const LITTLE_WORDS = new Set(
  'a an the and or for with of in on at to from by my me i is are it this that some any want need looking buy sell selling sale please used second hand old item price rs rupee rupees inr condition like brand'.split(' '),
)
const SEARCH_WORD_MAX = 40
const SEARCH_WORDS_KEPT = 10

function singular(word) {
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`
  if (/(sses|ches|shes|xes)$/.test(word)) return word.slice(0, -2)
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word) && word.length > 3) return word.slice(0, -1)
  return word
}

function keep(word) {
  return !LITTLE_WORDS.has(word) && (word.length > 1 || /^\p{N}$/u.test(word))
}

export function wordsOf(text) {
  if (typeof text !== 'string') return []
  const found = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []
  const words = found.filter(keep).map(singular).filter((word) => !LITTLE_WORDS.has(word))
  return [...new Set(words)]
}

export function cleanSearchWords(value) {
  if (!Array.isArray(value)) return []
  const words = value
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length >= 1 && item.length <= SEARCH_WORD_MAX)
  return [...new Set(words)].slice(0, SEARCH_WORDS_KEPT)
}
