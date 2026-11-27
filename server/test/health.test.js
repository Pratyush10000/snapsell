import { it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { testConfig } from './helpers/testConfig.js'

it('answers the health check', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/health')
  expect(res.status).toBe(200); expect(res.body).toEqual({ ok: true })
})
it('answers unknown paths with JSON', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/nope')
  expect(res.status).toBe(404); expect(res.body).toEqual({ error: 'Not found.' })
})
