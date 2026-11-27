import { it, expect } from 'vitest'
import { createAiRouter } from '../src/ai/aiRouter.js'
import { createFakeReader } from '../src/ai/fakeReader.js'

const raw = { title: 't' }
const setup = (geminiResults = [], groqResults = []) => {
  let t = 0
  const gemini = createFakeReader({ name: 'gemini', results: geminiResults })
  const groq = createFakeReader({ name: 'groq', results: groqResults })
  return { gemini, groq, advance: (ms) => { t += ms }, router: createAiRouter({ gemini, groq, now: () => t }) }
}
const ask = (router, geminiAllowed = true) => router.read(Buffer.from('a'), { geminiAllowed })

it('uses Gemini when allowed', async () => {
  const s = setup([{ kind: 'answer', raw }])
  expect(await ask(s.router)).toEqual({ status: 'done', raw, provider: 'gemini' }); expect(s.groq.calls).toBe(0)
})
it('skips Gemini for visitors outside the Gemini list', async () => {
  const s = setup([], [{ kind: 'answer', raw }])
  expect(await ask(s.router, false)).toEqual({ status: 'done', raw, provider: 'groq' }); expect(s.gemini.calls).toBe(0)
})
it('refuses a photo Gemini blocks and never asks Groq', async () => {
  const s = setup([{ kind: 'blocked' }])
  expect(await ask(s.router)).toEqual({ status: 'refused' }); expect(s.groq.calls).toBe(0)
})
it('asks Groq once when Gemini errors', async () => {
  const s = setup([{ kind: 'error', status: 500 }], [{ kind: 'answer', raw }])
  expect((await ask(s.router)).provider).toBe('groq'); expect(s.groq.calls).toBe(1)
})
it('pauses Gemini for 10 minutes after a 429', async () => {
  const s = setup([{ kind: 'error', status: 429 }, { kind: 'answer', raw }])
  await ask(s.router); s.advance(9 * 60_000); await ask(s.router)
  expect(s.gemini.calls).toBe(1)
  s.advance(60_001); await ask(s.router)
  expect(s.gemini.calls).toBe(2)
})
it('logs each AI error and block with only the AI name and status', async () => {
  const logs = []
  const gemini = createFakeReader({ name: 'gemini', results: [{ kind: 'error', status: 500 }, { kind: 'blocked' }] })
  const groq = createFakeReader({ name: 'groq', results: [{ kind: 'error', status: null }] })
  const router = createAiRouter({ gemini, groq, now: () => 0, log: (line) => logs.push(line) })
  await ask(router); await ask(router)
  expect(logs).toEqual([
    '{"event":"ai_error","ai":"gemini","status":500}',
    '{"event":"ai_error","ai":"groq","status":null}',
    '{"event":"ai_blocked","ai":"gemini"}',
  ])
})
it('fails when both fail, and a Groq block counts as a failure', async () => {
  expect(await ask(setup([{ kind: 'error', status: 500 }], [{ kind: 'error', status: 500 }]).router)).toEqual({ status: 'failed' })
  expect(await ask(setup([], [{ kind: 'blocked' }]).router, false)).toEqual({ status: 'failed' })
})
