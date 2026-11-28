import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import bcrypt from 'bcrypt'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/userModel.js'
import { testConfig } from './helpers/testConfig.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

const asha = { name: 'Asha', email: 'Asha@Example.COM', password: 'long-password', isAdult: true }
let app
beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
beforeEach(() => { app = createApp({ config: testConfig() }) })

describe('sign up and log in', () => {
  it('signs up and returns a token and the user without the password hash', async () => {
    const res = await request(app).post('/api/auth/signup').send(asha)
    expect(res.status).toBe(201); expect(typeof res.body.token).toBe('string')
    expect(res.body.user).toEqual({ id: expect.any(String), name: 'Asha' })
    expect(JSON.stringify(res.body)).not.toContain('passwordHash')
  })
  it('stores the email in lower case', async () => {
    await request(app).post('/api/auth/signup').send(asha)
    const res = await request(app).post('/api/auth/login').send({ email: 'asha@example.com', password: 'long-password' })
    expect(res.status).toBe(200)
  })
  it('refuses a duplicate email with a friendly message', async () => {
    await request(app).post('/api/auth/signup').send(asha)
    const res = await request(app).post('/api/auth/signup').send(asha)
    expect(res.status).toBe(409); expect(res.body).toEqual({ error: 'An account with this email already exists.' })
  })
  it('requires the 18-or-older box', async () => {
    const res = await request(app).post('/api/auth/signup').send({ ...asha, isAdult: false })
    expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'You must be 18 or older to use SnapSell.' })
  })
  it('rejects a short password', async () => {
    const res = await request(app).post('/api/auth/signup').send({ ...asha, password: 'short' })
    expect(res.status).toBe(400)
  })
  it('rejects a huge email quickly', async () => {
    const email = 'a@' + '.'.repeat(20000) + '@'
    const started = performance.now()
    const res = await request(app).post('/api/auth/signup').send({ ...asha, email })
    expect(performance.now() - started).toBeLessThan(100)
    expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'Please enter a valid email.' })
  })
  it('refuses .invalid emails, so nobody can take a guest or sample address', async () => {
    for (const email of ['samples@snapsell.invalid', 'guest-0123456789abcdef@demo.snapsell.invalid', ' Asha@Example.INVALID ']) {
      const res = await request(app).post('/api/auth/signup').send({ ...asha, email })
      expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'Please enter a valid email.' })
    }
    expect(await User.countDocuments()).toBe(0)
  })
  it('rejects a wrong password', async () => {
    await request(app).post('/api/auth/signup').send(asha)
    const res = await request(app).post('/api/auth/login').send({ email: asha.email, password: 'wrong-password' })
    expect(res.status).toBe(401); expect(res.body).toEqual({ error: 'Email or password is wrong.' })
  })
  it('hashes passwords with bcrypt cost 10', async () => {
    await request(app).post('/api/auth/signup').send(asha)
    const user = await User.findOne().select('+passwordHash')
    expect(bcrypt.getRounds(user.passwordHash)).toBe(10)
  })
  it('a faked X-Forwarded-For does not dodge the log-in limit', async () => {
    const tryLogin = (i) => request(app).post('/api/auth/login')
      .set('X-Forwarded-For', `10.0.0.${i}, 9.9.9.9, 172.70.0.1, 10.10.0.1`).send({ email: 'a@b.co', password: 'wrong-password' })
    for (let i = 0; i < 20; i++) await tryLogin(i)
    const res = await tryLogin(99)
    expect(res.status).toBe(429); expect(res.body).toEqual({ error: 'Too many tries. Please wait a few minutes.' })
  })
  it('allows only the client address (CORS)', async () => {
    const pre = (origin) => request(app).options('/api/auth/login').set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'authorization,content-type')
    expect((await pre('http://localhost:5173')).headers['access-control-allow-origin']).toBe('http://localhost:5173')
    expect((await pre('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined()
  })
})
