import { FIELDS } from '../listings/listingRules.js'

const percentOf = (part, whole) => (whole === 0 ? 0 : Math.round((part / whole) * 100))

export function scoreCategories(rows) {
  const correct = rows.filter((r) => r.actual && r.actual === r.expected).length
  return { total: rows.length, correct, percent: percentOf(correct, rows.length) }
}

export function scoreCategoriesFair(rows) {
  const correct = rows.filter((r) => r.actual && (r.actual === r.expected || (r.alsoAccepted || []).includes(r.actual))).length
  return { total: rows.length, correct, percent: percentOf(correct, rows.length) }
}

export function scoreItemCounts(rows) {
  const misses = rows.map((r) => Math.abs(r.expected - (Number.isInteger(r.actual) ? r.actual : 0)))
  const total = rows.length
  const averageMiss = total === 0 ? 0 : Math.round((misses.reduce((a, b) => a + b, 0) / total) * 10) / 10
  return {
    total,
    exact: misses.filter((m) => m === 0).length,
    withinOne: misses.filter((m) => m <= 1).length,
    averageMiss,
  }
}

export function fieldsKept(listings) {
  const read = listings.filter((l) => ['gemini', 'groq'].includes(l.aiSuggestion?.provider))
  let allFilled = 0
  let allKept = 0
  const fields = FIELDS.map((field) => {
    let filled = 0
    let kept = 0
    for (const l of read) {
      if ((l.aiSuggestion.blankFields || []).includes(field)) continue
      filled += 1
      if (!(l.aiSuggestion.changedFields || []).includes(field)) kept += 1
    }
    allFilled += filled
    allKept += kept
    return { field, filled, kept, percent: percentOf(kept, filled) }
  })
  return { fields, overall: { filled: allFilled, kept: allKept, percent: percentOf(allKept, allFilled) } }
}
