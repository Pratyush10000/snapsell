import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest'
import request from 'supertest'
import { OAuth2Client } from 'google-auth-library'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/userModel.js'
import { createGoogleVerifier } from '../src/auth/googleVerifier.js'
import { testConfig } from './helpers/testConfig.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
afterEach(() => vi.restoreAllMocks())

const priya = { sub: '1001', email: 'Priya.Sharma@gmail.com', email_verified: true, name: 'Priya Sharma', given_name: 'Priya' }
const fakeGoogle = (tokens) => async (credential) => {
  if (!tokens[credential]) throw new Error('Invalid token signature')
  return tokens[credential]
}
const appWith = (tokens) => createApp({ config: testConfig(), verifyGoogleToken: fakeGoogle(tokens) })
const google = (app, body) => request(app).post('/api/auth/google').send(body)
const signUp = (app, email) => request(app).post('/api/auth/signup').send({ name: 'Asha', email, password: 'long-password', isAdult: true })

describe('POST /api/auth/google', () => {
  it('says Google sign-in is off when no client ID is set', async () => {
    const res = await google(createApp({ config: testConfig() }), { credential: 'good', isAdult: true })
    expect(res.status).toBe(404); expect(res.body).toEqual({ error: 'Google sign-in is not set up.' })
  })

  it('creates an account with the first name only, and signs in', async () => {
    const res = await google(appWith({ good: priya }), { credential: 'good', isAdult: true })
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ token: expect.any(String), user: { id: expect.any(String), name: 'Priya' } })
    const user = await User.findById(res.body.user.id).select('+passwordHash')
    expect(user).toMatchObject({ email: 'priya.sharma@gmail.com', googleId: '1001', isAdult: true, isGuest: false })
    expect(typeof user.passwordHash).toBe('string')
  })

  it('needs the 18+ confirmation for a new account', async () => {
    const res = await google(appWith({ good: priya }), { credential: 'good' })
    expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'You must be 18 or older to use SnapSell.' })
    expect(await User.countDocuments()).toBe(0)
  })

  it('signs a returning Google user into the same account', async () => {
    const app = appWith({ good: priya })
    const first = await google(app, { credential: 'good', isAdult: true })
    const again = await google(app, { credential: 'good' })
    expect(again.status).toBe(200); expect(again.body.user.id).toBe(first.body.user.id)
    expect(await User.countDocuments()).toBe(1)
  })

  it('refuses a token Google did not sign, a missing token and an unverified email', async () => {
    const app = appWith({ unverified: { ...priya, email_verified: false } })
    for (const body of [{ credential: 'forged', isAdult: true }, { isAdult: true }, { credential: 'x'.repeat(5000), isAdult: true }, { credential: 'unverified', isAdult: true }]) {
      const res = await google(app, body)
      expect(res.status).toBe(401); expect(res.body).toEqual({ error: 'Google sign-in did not work. Please try again.' })
    }
    expect(await User.countDocuments()).toBe(0)
  })

  it('never joins an account someone made with the same email, even a Gmail or company one', async () => {
    const app = appWith({ gmail: priya, managed: { sub: '2002', email: 'ravi@company.in', email_verified: true, given_name: 'Ravi', hd: 'company.in' } })
    const first = await signUp(app, 'priya.sharma@gmail.com')
    await signUp(app, 'ravi@company.in')
    for (const credential of ['gmail', 'managed']) {
      const res = await google(app, { credential, isAdult: true })
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'An account with this email already exists. Log in with your password.' })
    }
    expect(await User.countDocuments({ googleId: { $exists: true } })).toBe(0)
    expect((await User.findById(first.body.user.id)).googleId).toBeUndefined()
  })

  it('does not hand an email to a second Google account', async () => {
    const app = appWith({ good: priya, other: { ...priya, sub: '9009' } })
    await google(app, { credential: 'good', isAdult: true })
    const res = await google(app, { credential: 'other', isAdult: true })
    expect(res.status).toBe(409); expect(await User.countDocuments()).toBe(1)
  })

  it('gives both tries the same account when a new user signs in twice at once', async () => {
    const app = appWith({ good: priya })
    const [a, b] = await Promise.all([google(app, { credential: 'good', isAdult: true }), google(app, { credential: 'good', isAdult: true })])
    expect([a.status, b.status].sort()).toEqual([200, 201])
    expect(a.body.user.id).toBe(b.body.user.id); expect(await User.countDocuments()).toBe(1)
  })

  it('logs why Google sign-in was refused, never the token or the email', async () => {
    const lines = []
    const app = createApp({ config: testConfig(), log: (line) => lines.push(line), verifyGoogleToken: async (credential) => {
      if (credential === 'unverified') return { ...priya, email_verified: false }
      throw new Error('Wrong recipient, payload audience != requiredAudience: eyJhbGciOi.secret-token-part priya.sharma@gmail.com')
    } })
    await google(app, { credential: 'eyJhbGciOi.secret-token-part', isAdult: true })
    await google(app, { credential: 'unverified', isAdult: true })
    expect(lines).toEqual([
      JSON.stringify({ event: 'google_sign_in_refused', reason: 'Wrong recipient' }),
      JSON.stringify({ event: 'google_sign_in_refused', reason: 'email not verified' }),
    ])
  })

  it('keeps names short, prefers the first name, and never shows the email', async () => {
    const app = appWith({
      long: { ...priya, sub: '3003', email: 'a@gmail.com', given_name: 'A'.repeat(80) },
      full: { sub: '5005', email: 'meera.n@gmail.com', email_verified: true, name: 'Meera Nair' },
      none: { sub: '4004', email: 'kiran.k@gmail.com', email_verified: true },
    })
    expect((await google(app, { credential: 'long', isAdult: true })).body.user.name).toBe('A'.repeat(60))
    expect((await google(app, { credential: 'full', isAdult: true })).body.user.name).toBe('Meera Nair')
    expect((await google(app, { credential: 'none', isAdult: true })).body.user.name).toMatch(/^Seller \d{4}$/)
  })
})

describe('createGoogleVerifier', () => {
  it('always checks the token was made for SnapSell\'s client ID', async () => {
    const spy = vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({ getPayload: () => priya })
    expect(await createGoogleVerifier('snapsell-client.apps.googleusercontent.com')('token-1')).toEqual(priya)
    expect(spy).toHaveBeenCalledWith({ idToken: 'token-1', audience: 'snapsell-client.apps.googleusercontent.com' })
  })
  it('refuses to start without a client ID', () => {
    expect(() => createGoogleVerifier('')).toThrow('A Google client ID is needed')
  })
})
