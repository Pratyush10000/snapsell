import request from 'supertest'
import { createApp } from '../../src/app.js'
import { createAiRouter } from '../../src/ai/aiRouter.js'
import { createFakeReader } from '../../src/ai/fakeReader.js'
import { createFakeStorage } from '../../src/storage/fakeStorage.js'
import { createFakeCleanChecker } from './fakeCleanChecker.js'
import { testConfig } from './testConfig.js'

export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])

export const ANSWER = {
  title: 'Wooden study table',
  description: 'Solid wooden study table with one drawer, lightly used.',
  category: 'Furniture',
  condition: 'Good',
  price: 1500,
}

export const BOTTLE = { title: 'Steel water bottle', description: 'One litre steel bottle with no dents.', category: 'Home & Kitchen', condition: 'Like new', price: 250 }
export const ITEMS = [
  { box_2d: [100, 200, 500, 600], ...ANSWER, searchWords: ['desk'] },
  { box_2d: [500, 100, 900, 400], ...BOTTLE, searchWords: ['bottle', 'flask'] },
]
export const ITEMS_ANSWER = { items: ITEMS }

export const fp = (n) => String(n).padStart(64, '0')

export function makeTestApp({ geminiResults = [], groqResults = [], countries = {}, cleanResults = [], config = {} } = {}) {
  const clock = {
    time: Date.UTC(2026, 10, 27, 6),
    now() {
      return clock.time
    },
    advance(ms) {
      clock.time += ms
    },
  }
  const gemini = createFakeReader({ name: 'gemini', results: geminiResults })
  const groq = createFakeReader({ name: 'groq', results: groqResults })
  const storage = createFakeStorage()
  const logs = []
  const log = (line) => logs.push(line)
  const countryOf = (ip) => {
    const address = ip.replace(/^::ffff:/, '')
    if (address in countries) return countries[address]
    if (address === '127.0.0.1') return 'IN'
    return null
  }
  const cleanChecker = createFakeCleanChecker({ results: cleanResults })
  const aiRouter = createAiRouter({ gemini, groq, now: clock.now, log })
  const scheduled = []
  const schedule = (fn, ms) => {
    scheduled.push({ fn, ms })
  }
  const hub = {
    sent: [],
    sendToUser(userId, event, data) {
      hub.sent.push({ userId: String(userId), event, data })
    },
  }
  const app = createApp({
    config: testConfig(config),
    storage,
    aiRouter,
    countryOf,
    now: clock.now,
    checkCleanedPhoto: cleanChecker,
    chatHub: hub,
    log,
    schedule,
  })
  return { app, storage, gemini, groq, clock, logs, cleanChecker, hub, scheduled }
}

export async function signUpSeller(app, email = 'seller@example.com') {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ name: 'Asha', email, password: 'long-password', isAdult: true })
  return { token: res.body.token, userId: res.body.user.id }
}
