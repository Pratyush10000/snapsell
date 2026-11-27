export function createAiRouter({ gemini, groq, now, pauseMs = 600000 }) {
  let pausedUntil = 0

  async function read(jpeg, { geminiAllowed }) {
    if (geminiAllowed && now() >= pausedUntil) {
      const result = await gemini.read(jpeg)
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

    const result = await groq.read(jpeg)
    if (result.kind === 'answer') {
      return { status: 'done', raw: result.raw, provider: groq.name }
    }
    return { status: 'failed' }
  }

  return { read }
}
