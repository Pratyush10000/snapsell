import { GoogleGenAI } from '@google/genai'
import { PHOTO_PROMPT, ANSWER_JSON_SCHEMA, parseAnswer } from './prompt.js'

const BLOCKED_REASONS = ['SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY', 'BLOCKLIST', 'SPII']

export function createGeminiReader({ apiKey, model, client }) {
  const gemini = client ?? new GoogleGenAI({ apiKey, httpOptions: { timeout: 25000 } })

  async function read(jpeg) {
    try {
      const response = await gemini.models.generateContent({
        model,
        contents: [{ inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } }, PHOTO_PROMPT],
        config: { responseMimeType: 'application/json', responseJsonSchema: ANSWER_JSON_SCHEMA },
      })
      if (response.promptFeedback?.blockReason) return { kind: 'blocked' }
      if (BLOCKED_REASONS.includes(response.candidates?.[0]?.finishReason)) return { kind: 'blocked' }
      const raw = parseAnswer(response.text)
      return raw ? { kind: 'answer', raw } : { kind: 'error', status: null }
    } catch (err) {
      return { kind: 'error', status: err.status ?? null }
    }
  }

  return { name: 'gemini', read }
}
