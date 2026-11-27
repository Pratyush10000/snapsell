import { it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { signToken } from '../src/auth/tokens.js'
import { testConfig } from './helpers/testConfig.js'
import { JPEG, fp } from './helpers/testApp.js'

const setup = (deps = {}) => {
  const logs = []
  const app = createApp({ config: testConfig(), log: (line) => logs.push(line), ...deps })
  return { app, logs }
}

it('answers broken JSON with 400 and never logs the body', async () => {
  const { app, logs } = setup()
  const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json')
    .send('{"email":"a@b.co","password":"MySecretPass1"')
  expect(res.status).toBe(400); expect(res.body).toEqual({ error: 'Something went wrong.' })
  expect(logs).toEqual(['{"event":"bad_request","type":"entity.parse.failed","status":400}'])
  expect(logs.some((line) => line.includes('MySecretPass1'))).toBe(false)
})
it('answers a JSON body over 20 KB with 413', async () => {
  const { app, logs } = setup()
  const res = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(21 * 1024) })
  expect(res.status).toBe(413); expect(res.body).toEqual({ error: 'Something went wrong.' })
  expect(logs).toEqual(['{"event":"bad_request","type":"entity.too.large","status":413}'])
})
it('answers any other error with 500 and logs a short line', async () => {
  const { app, logs } = setup({ countryOf: () => { throw new Error('x'.repeat(3000)) } })
  const res = await request(app).post('/api/photos/read').set('Authorization', `Bearer ${signToken('u1', 'test-secret')}`)
    .field('fingerprint', fp(1)).attach('photo', JPEG, 'photo.jpg')
  expect(res.status).toBe(500); expect(res.body).toEqual({ error: 'Something went wrong.' })
  expect(logs).toHaveLength(1)
  const line = JSON.parse(logs[0])
  expect(line).toMatchObject({ event: 'server_error', name: 'Error', message: 'x'.repeat(300) })
  expect(line.stack).toHaveLength(2000)
})
