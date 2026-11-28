import { it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { createApp } from '../src/app.js'
import { User } from '../src/auth/userModel.js'
import { testConfig } from './helpers/testConfig.js'
import { startTestDb, clearTestDb, stopTestDb } from './helpers/testDb.js'

let app
beforeAll(startTestDb); afterEach(clearTestDb); afterAll(stopTestDb)
beforeEach(() => { app = createApp({ config: testConfig() }) })
const demo = () => request(app).post('/api/auth/demo').send({})

it('makes a new guest each time, with a 24-hour token', async () => {
  const a = await demo(); const b = await demo()
  expect(a.status).toBe(201); expect(a.body.user).toEqual({ id: expect.any(String), name: expect.stringMatching(/^Guest \d{4}$/), guest: true })
  expect(b.body.user.id).not.toBe(a.body.user.id)
  const { iat, exp, sub } = jwt.decode(a.body.token); expect(exp - iat).toBe(86400); expect(sub).toBe(a.body.user.id)
  const guest = await User.findById(a.body.user.id).lean()
  expect(guest).toMatchObject({ isGuest: true, isAdult: true }); expect(guest.email).toMatch(/^guest-[0-9a-f]{16}@demo\.snapsell\.invalid$/)
})
it("can't be logged into by email", async () => {
  const { body } = await demo(); const { email } = await User.findById(body.user.id).lean()
  expect((await request(app).post('/api/auth/login').send({ email, password: 'long-password' })).status).toBe(401)
})
it('works like any other login', async () => {
  const { body } = await demo()
  expect((await request(app).get('/api/listings/mine').set('Authorization', `Bearer ${body.token}`)).body).toEqual({ listings: [] })
})
it('allows 10 guests an hour from one address', async () => {
  for (let i = 0; i < 10; i += 1) expect((await demo()).status).toBe(201)
  const res = await demo(); expect(res.status).toBe(429); expect(res.body).toEqual({ error: 'Too many demo accounts from this network. Please try again in an hour.' })
})
it('keeps normal sign-up replies without a guest field', async () => {
  const res = await request(app).post('/api/auth/signup').send({ name: 'Asha', email: 'a@x.co', password: 'long-password', isAdult: true })
  expect(res.body.user).toEqual({ id: expect.any(String), name: 'Asha' })
  expect((await User.findOne().lean()).isGuest).toBe(false)
})
