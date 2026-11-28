import { readFile, writeFile } from 'node:fs/promises'
import { loadConfig } from '../src/config.js'
import { createGeminiReader } from '../src/ai/geminiReader.js'
import { createGroqReader } from '../src/ai/groqReader.js'
import { createAiRouter } from '../src/ai/aiRouter.js'
import { ONE_ITEM, MANY_ITEMS } from '../src/ai/prompt.js'
import { checkAiAnswer } from '../src/listings/listingRules.js'
import { checkItems } from '../src/photos/items.js'
import { scoreCategories, scoreItemCounts } from '../src/measure/score.js'

const rootUrl = new URL('../../', import.meta.url)
const config = loadConfig({ ...process.env, NODE_ENV: 'development' })

const gemini = createGeminiReader(config.gemini)
const groq = createGroqReader(config.groq)
const router = createAiRouter({ gemini, groq, now: Date.now, log: (line) => console.log(line) })

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const answers = JSON.parse(await readFile(new URL('measure/answers.json', rootUrl), 'utf8'))

const oneRows = []
const manyRows = []

for (const [index, entry] of answers.entries()) {
  const jpeg = await readFile(new URL(entry.file, rootUrl))
  const job = entry.kind === 'many' ? MANY_ITEMS : ONE_ITEM
  const started = Date.now()
  const result = await router.read(jpeg, { geminiAllowed: true, job })
  const ms = Date.now() - started
  const done = result.status === 'done'
  const provider = done ? result.provider : 'failed'

  if (entry.kind === 'many') {
    const actual = done ? checkItems(result.raw).length : null
    manyRows.push({ file: entry.file, expected: entry.items, actual, provider, ms })
  } else {
    const actual = done ? checkAiAnswer(result.raw).fields.category : null
    oneRows.push({ file: entry.file, expected: entry.category, actual, provider, ms })
  }
  console.log(`${index + 1}/${answers.length} ${entry.file}: ${provider}, ${ms} ms`)
  await wait(4000)
}

const category = scoreCategories(oneRows)
const items = scoreItemCounts(manyRows)

const categoryLine = `Category: ${category.correct} of ${category.total} right (${category.percent}%)`
const itemsLine = `Items: ${items.exact} of ${items.total} exact, ${items.withinOne} within one, average miss ${items.averageMiss}`

const cell = (value) => String(value ?? 'none').replaceAll('|', '/')

const oneTable = [
  '| File | Expected | AI answer | AI | ms |',
  '| --- | --- | --- | --- | --- |',
  ...oneRows.map((r) => `| ${cell(r.file)} | ${cell(r.expected)} | ${cell(r.actual)} | ${cell(r.provider)} | ${r.ms} |`),
]
const manyTable = [
  '| File | Expected | Found | AI | ms |',
  '| --- | --- | --- | --- | --- |',
  ...manyRows.map((r) => `| ${cell(r.file)} | ${cell(r.expected)} | ${cell(r.actual)} | ${cell(r.provider)} | ${r.ms} |`),
]

const report = [
  '# SnapSell measuring results',
  '',
  `Date: ${new Date().toISOString().slice(0, 10)}`,
  '',
  `Gemini model: ${config.gemini.model || 'not set'}`,
  `Groq model: ${config.groq.model}`,
  '',
  categoryLine,
  '',
  itemsLine,
  '',
  '## One-item photos',
  '',
  ...oneTable,
  '',
  '## Several-items photos',
  '',
  ...manyTable,
  '',
].join('\n')

await writeFile(new URL('measure/results.md', rootUrl), report)

console.log(categoryLine)
console.log(itemsLine)
