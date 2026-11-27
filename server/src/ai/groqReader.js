import Groq from 'groq-sdk'
import { PHOTO_PROMPT, parseAnswer } from './prompt.js'

export function createGroqReader({ apiKey, model, client }) {
  const groq = client ?? new Groq({ apiKey, timeout: 25000, maxRetries: 0 })

  async function read(jpeg) {
    try {
      const response = await groq.chat.completions.create({
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PHOTO_PROMPT },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } },
            ],
          },
        ],
        response_format: { type: 'json_object' },
        reasoning_effort: 'none',
        max_completion_tokens: 600,
      })
      const raw = parseAnswer(response.choices?.[0]?.message?.content)
      return raw ? { kind: 'answer', raw } : { kind: 'error', status: null }
    } catch (err) {
      return { kind: 'error', status: err.status ?? null }
    }
  }

  return { name: 'groq', read }
}
