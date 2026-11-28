import { ONE_ITEM } from './prompt.js'

export function createAiRouter({ gemini, groq, now, pauseMs = 600000, log = () => {} }) {
  let pausedUntil = 0

  async function ask(reader, jpeg, job) {
    const result = await reader.read(jpeg, job)
    if (result.kind === 'error') {
      log(JSON.stringify({ event: 'ai_error', ai: reader.name, status: result.status ?? null }))
    }
    if (result.kind === 'blocked') {
      log(JSON.stringify({ event: 'ai_blocked', ai: reader.name }))
    }
    return result
  }

  async function read(jpeg, { geminiAllowed, job = ONE_ITEM }) {
    if (geminiAllowed && now() >= pausedUntil) {
      const result = await ask(gemini, jpeg, job)
      if (result.kind === 'answer') {
        return { status: 'done', raw: result.raw, provider: gemini.name }
      }
      if (result.kind === 'blocked') {
        return { status: 'refused' }
      }
      if (result.kind === 'error' && result.status === 429) {
        pausedUntil = now() + pauseMs
      }
    }

    const result = await ask(groq, jpeg, job)
    if (result.kind === 'answer') {
      return { status: 'done', raw: result.raw, provider: groq.name }
    }
    return { status: 'failed' }
  }

  return { read }
}
