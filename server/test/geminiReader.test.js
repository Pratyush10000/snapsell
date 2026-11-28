import { it, expect, vi } from 'vitest'
import { createGeminiReader } from '../src/ai/geminiReader.js'
import { PHOTO_PROMPT, ANSWER_JSON_SCHEMA, MANY_PROMPT, MANY_JSON_SCHEMA, MANY_ITEMS } from '../src/ai/prompt.js'

const answer = { title: 'Wooden study table', description: 'Solid wood.', category: 'Furniture', condition: 'Good', price: 1500 }
const jpeg = Buffer.from([0xff, 0xd8, 0xff])
const readerFor = (impl) => {
  const generateContent = vi.fn(impl)
  return { generateContent, reader: createGeminiReader({ apiKey: 'k', model: 'gm', client: { models: { generateContent } } }) }
}

it('returns the parsed answer and sends the photo as JPEG with the JSON shape', async () => {
  const { reader, generateContent } = readerFor(async () => ({ text: JSON.stringify(answer), candidates: [{ finishReason: 'STOP' }] }))
  expect(await reader.read(jpeg)).toEqual({ kind: 'answer', raw: answer })
  const [args] = generateContent.mock.calls[0]
  expect(args.model).toBe('gm'); expect(args.contents[0].inlineData.mimeType).toBe('image/jpeg')
  expect(args.config).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: expect.any(Object) })
})
it('reports a blocked prompt as blocked', async () =>
  expect(await readerFor(async () => ({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } })).reader.read(jpeg)).toEqual({ kind: 'blocked' }))
it('reports a safety stop as blocked', async () =>
  expect(await readerFor(async () => ({ text: '', candidates: [{ finishReason: 'SAFETY' }] })).reader.read(jpeg)).toEqual({ kind: 'blocked' }))
it('reports unreadable JSON as an error', async () =>
  expect(await readerFor(async () => ({ text: 'not json', candidates: [{ finishReason: 'STOP' }] })).reader.read(jpeg)).toEqual({ kind: 'error', status: null }))
it('reports an API error with its status', async () =>
  expect(await readerFor(async () => { throw Object.assign(new Error('quota'), { status: 429 }) }).reader.read(jpeg)).toEqual({ kind: 'error', status: 429 }))

it('sends the one-item prompt and schema by default', async () => {
  const { reader, generateContent } = readerFor(async () => ({ text: JSON.stringify(answer), candidates: [{ finishReason: 'STOP' }] }))
  await reader.read(jpeg)
  const [args] = generateContent.mock.calls[0]
  expect(args.contents[1]).toBe(PHOTO_PROMPT); expect(args.config.responseJsonSchema).toBe(ANSWER_JSON_SCHEMA)
})
it('sends the several-items prompt and schema for that job', async () => {
  const { reader, generateContent } = readerFor(async () => ({ text: '{"items":[]}', candidates: [{ finishReason: 'STOP' }] }))
  expect(await reader.read(jpeg, MANY_ITEMS)).toEqual({ kind: 'answer', raw: { items: [] } })
  const [args] = generateContent.mock.calls[0]
  expect(args.contents[1]).toBe(MANY_PROMPT); expect(args.config.responseJsonSchema).toBe(MANY_JSON_SCHEMA)
})
it('reports a several-items reply without an items list as an error', async () =>
  expect(await readerFor(async () => ({ text: JSON.stringify(answer), candidates: [{ finishReason: 'STOP' }] })).reader.read(jpeg, MANY_ITEMS))
    .toEqual({ kind: 'error', status: null }))
