import { readFile, writeFile } from 'node:fs/promises'
import { loadConfig } from '../src/config.js'
import { createGeminiReader } from '../src/ai/geminiReader.js'
import { createGroqReader } from '../src/ai/groqReader.js'
import { createAiRouter } from '../src/ai/aiRouter.js'
import { ONE_ITEM, MANY_ITEMS } from '../src/ai/prompt.js'
import { checkAiAnswer } from '../src/listings/listingRules.js'
import { checkItems } from '../src/photos/items.js'
import { buildResults } from '../src/measure/report.js'

const missing = ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GROQ_API_KEY', 'GROQ_MODEL'].filter((name) => !process.env[name])
if (missing.length > 0) {
  for (const name of missing) console.log(`Missing ${name} in server/.env.`)
  process.exit(1)
}

const rootUrl = new URL('../../', import.meta.url)
const config = loadConfig({ ...process.env, NODE_ENV: 'development' })

const gemini = createGeminiReader(config.gemini)
const groq = createGroqReader(config.groq)
const router = createAiRouter({ gemini, groq, now: Date.now, log: (line) => console.log(line) })

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const answers = JSON.parse(await readFile(new URL('measure/answers.json', rootUrl), 'utf8'))

const rows = []
let noAnswerInARow = 0
let stoppedEarly = false

const save = async () => {
  const meta = {
    date: new Date().toISOString().slice(0, 10),
    geminiModel: config.gemini.model,
    groqModel: config.groq.model,
    stoppedEarly,
  }
  await writeFile(new URL('measure/results.md', rootUrl), buildResults(rows, meta))
  await writeFile(new URL('measure/results.json', rootUrl), `${JSON.stringify(rows, null, 2)}\n`)
}

for (const [index, entry] of answers.entries()) {
  const jpeg = await readFile(new URL(entry.file, rootUrl))
  const job = entry.kind === 'many' ? MANY_ITEMS : ONE_ITEM
  const started = Date.now()
  const result = await router.read(jpeg, { geminiAllowed: true, job })
  const ms = Date.now() - started
  const done = result.status === 'done'
  const provider = done ? result.provider : result.status

  let actual = null
  if (done) actual = entry.kind === 'many' ? checkItems(result.raw).length : checkAiAnswer(result.raw).fields.category
  rows.push({
    file: entry.file,
    kind: entry.kind,
    expected: entry.kind === 'many' ? entry.items : entry.category,
    alsoAccepted: entry.alsoAccepted || [],
    actual,
    provider,
    ms,
  })

  noAnswerInARow = done ? 0 : noAnswerInARow + 1
  stoppedEarly = noAnswerInARow >= 3
  await save()
  console.log(`${index + 1}/${answers.length} ${entry.file}: ${provider}, ${ms} ms`)

  if (stoppedEarly) {
    console.log('Stopped early: 3 photos in a row got no answer.')
    process.exit(1)
  }
  if (index < answers.length - 1) await wait(entry.kind === 'many' ? 40000 : 20000)
}

console.log('Done. Results are in measure/results.md.')
