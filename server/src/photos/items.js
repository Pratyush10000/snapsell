import { checkAiAnswer, FIELDS } from '../listings/listingRules.js'
import { cleanSearchWords } from '../search/words.js'
import { MAX_ITEMS } from '../ai/prompt.js'

export function checkBox(value) {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(Number.isFinite)) return null
  const [ymin, xmin, ymax, xmax] = value.map(Math.round)
  if (ymin < 0 || xmin < 0 || ymax > 1000 || xmax > 1000 || ymin >= ymax || xmin >= xmax) return null
  return [ymin, xmin, ymax, xmax]
}

export function checkItems(raw, { keepBoxes = true } = {}) {
  if (!Array.isArray(raw?.items)) return []
  const kept = []
  for (const entry of raw.items) {
    if (kept.length >= MAX_ITEMS) break
    if (typeof entry !== 'object' || entry === null) continue
    const { fields, blankFields } = checkAiAnswer(entry)
    if (blankFields.length === FIELDS.length) continue
    kept.push({ answer: fields, blankFields, searchWords: cleanSearchWords(entry.searchWords), box: keepBoxes ? checkBox(entry.box_2d) : null })
  }
  return kept
}
