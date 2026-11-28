import { it, expect, vi } from 'vitest'
import { createGroqReader } from '../src/ai/groqReader.js'
import { PHOTO_PROMPT, MANY_PROMPT, MANY_ITEMS } from '../src/ai/prompt.js'

const answer = { title: 'Wooden study table', description: 'Solid wood.', category: 'Furniture', condition: 'Good', price: 1500 }
const create = vi.fn()
const reader = createGroqReader({ apiKey: 'k', model: 'qwen/qwen3.8-27b', client: { chat: { completions: { create } } } })

it('returns the parsed answer with JSON mode and no reasoning', async () => {
  create.mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify(answer) } }] })
  expect(await reader.read(Buffer.from([0xff, 0xd8, 0xff]))).toEqual({ kind: 'answer', raw: answer })
  const [args] = create.mock.calls[0]
  expect(args).toMatchObject({ model: 'qwen/qwen3.8-27b', response_format: { type: 'json_object' }, reasoning_effort: 'none' })
  expect(args.messages[0].content[1].image_url.url.startsWith('data:image/jpeg;base64,')).toBe(true)
})
it('reports a missing model as an error with its status', async () => {
  create.mockRejectedValueOnce(Object.assign(new Error('model not found'), { status: 404 }))
  expect(await reader.read(Buffer.from('a'))).toEqual({ kind: 'error', status: 404 })
})
it('reports empty content as an error', async () => {
  create.mockResolvedValueOnce({ choices: [{ message: { content: '' } }] })
  expect(await reader.read(Buffer.from('a'))).toEqual({ kind: 'error', status: null })
})

it('sends the one-item prompt with up to 600 tokens by default', async () => {
  create.mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify(answer) } }] })
  await reader.read(Buffer.from('a'))
  const [args] = create.mock.calls.at(-1)
  expect(args.messages[0].content[0].text).toBe(PHOTO_PROMPT); expect(args.max_completion_tokens).toBe(600)
})
it('sends the several-items prompt with up to 2500 tokens', async () => {
  create.mockResolvedValueOnce({ choices: [{ message: { content: '{"items":[]}' } }] })
  expect(await reader.read(Buffer.from('a'), MANY_ITEMS)).toEqual({ kind: 'answer', raw: { items: [] } })
  const [args] = create.mock.calls.at(-1)
  expect(args.messages[0].content[0].text).toBe(MANY_PROMPT); expect(args.max_completion_tokens).toBe(2500)
})
it('reports a several-items reply without an items list as an error', async () => {
  create.mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify(answer) } }] })
  expect(await reader.read(Buffer.from('a'), MANY_ITEMS)).toEqual({ kind: 'error', status: null })
})
