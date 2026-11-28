import { scoreCategories, scoreCategoriesFair, scoreItemCounts } from './score.js'

const cell = (value) => String(value ?? 'none').replaceAll('|', '/')

const categoryParts = (rows) => {
  const strict = scoreCategories(rows)
  const fair = scoreCategoriesFair(rows)
  return { strict, fair }
}

const providerLine = (name, rows) => {
  const one = rows.filter((r) => r.kind !== 'many')
  const many = rows.filter((r) => r.kind === 'many')
  const parts = []
  if (one.length > 0) {
    const { strict, fair } = categoryParts(one)
    parts.push(`category ${strict.correct} of ${strict.total} (${strict.percent}%), fair ${fair.correct} of ${fair.total} (${fair.percent}%)`)
  }
  if (many.length > 0) {
    const items = scoreItemCounts(many)
    parts.push(`items ${items.exact} of ${items.total} exact, ${items.withinOne} within one`)
  }
  return `${name}: ${parts.join('; ')}`
}

export function buildResults(rows, meta) {
  const oneRows = rows.filter((r) => r.kind !== 'many')
  const manyRows = rows.filter((r) => r.kind === 'many')
  const { strict, fair } = categoryParts(oneRows)
  const items = scoreItemCounts(manyRows)
  const by = (provider) => rows.filter((r) => r.provider === provider)

  const lines = [
    '# SnapSell measuring results',
    '',
    `Date: ${meta.date}`,
    '',
    `Gemini model: ${meta.geminiModel || 'not set'}`,
    `Groq model: ${meta.groqModel || 'not set'}`,
    '',
    `Photos read so far: ${rows.length}`,
    '',
  ]
  if (meta.stoppedEarly) lines.push('Stopped early: 3 photos in a row got no answer.', '')
  lines.push(
    `Category (strict): ${strict.correct} of ${strict.total} right (${strict.percent}%)`,
    '',
    `Category (fair: 7 photos that fit two categories accept either): ${fair.correct} of ${fair.total} right (${fair.percent}%)`,
    '',
    `Items: ${items.exact} of ${items.total} exact, ${items.withinOne} within one, average miss ${items.averageMiss}`,
    '',
    `Answered by: Gemini ${by('gemini').length}, Groq ${by('groq').length}; refused ${by('refused').length}; no answer ${by('failed').length}`,
    '',
  )
  for (const [name, provider] of [['Gemini', 'gemini'], ['Groq', 'groq']]) {
    const own = by(provider)
    if (own.length > 0) lines.push(providerLine(name, own), '')
  }
  lines.push(
    '## One-item photos',
    '',
    '| File | Expected | AI answer | AI | ms |',
    '| --- | --- | --- | --- | --- |',
    ...oneRows.map((r) => `| ${cell(r.file)} | ${cell(r.expected)} | ${cell(r.actual)} | ${cell(r.provider)} | ${r.ms} |`),
    '',
    '## Several-items photos',
    '',
    '| File | Expected | Found | AI | ms |',
    '| --- | --- | --- | --- | --- |',
    ...manyRows.map((r) => `| ${cell(r.file)} | ${cell(r.expected)} | ${cell(r.actual)} | ${cell(r.provider)} | ${r.ms} |`),
    '',
  )
  return lines.join('\n')
}
