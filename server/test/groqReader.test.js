import { it, expect, vi } from 'vitest'
import { createGroqReader } from '../src/ai/groqReader.js'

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
