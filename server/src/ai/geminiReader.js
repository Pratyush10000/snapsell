import { GoogleGenAI } from '@google/genai'
import { ONE_ITEM } from './prompt.js'

const BLOCKED_REASONS = ['SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY', 'BLOCKLIST', 'SPII']

export function createGeminiReader({ apiKey, model, client }) {
  const gemini = client ?? new GoogleGenAI({ apiKey, httpOptions: { timeout: 25000 } })

  async function read(jpeg, job = ONE_ITEM) {
    try {
      const response = await gemini.models.generateContent({
        model,
        contents: [{ inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } }, job.prompt],
        config: { responseMimeType: 'application/json', responseJsonSchema: job.schema },
      })
      if (response.promptFeedback?.blockReason) return { kind: 'blocked' }
      if (BLOCKED_REASONS.includes(response.candidates?.[0]?.finishReason)) return { kind: 'blocked' }
      const raw = job.parse(response.text)
      return raw ? { kind: 'answer', raw } : { kind: 'error', status: null }
    } catch (err) {
      return { kind: 'error', status: err.status ?? null }
    }
  }

  return { name: 'gemini', read }
}
