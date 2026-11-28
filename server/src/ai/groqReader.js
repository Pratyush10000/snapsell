import Groq from 'groq-sdk'
import { ONE_ITEM } from './prompt.js'

export function createGroqReader({ apiKey, model, client }) {
  const groq = client ?? new Groq({ apiKey, timeout: 25000, maxRetries: 0 })

  async function read(jpeg, job = ONE_ITEM) {
    try {
      const response = await groq.chat.completions.create({
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: job.prompt },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } },
            ],
          },
        ],
        response_format: { type: 'json_object' },
        reasoning_effort: 'none',
        max_completion_tokens: job.groqMaxTokens,
      })
      const raw = job.parse(response.choices?.[0]?.message?.content)
      return raw ? { kind: 'answer', raw } : { kind: 'error', status: null }
    } catch (err) {
      return { kind: 'error', status: err.status ?? null }
    }
  }

  return { name: 'groq', read }
}
