import { it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { testConfig } from './helpers/testConfig.js'

it('answers the health check', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/health')
  expect(res.status).toBe(200); expect(res.body).toEqual({ ok: true })
})
it('shows the shape of the visitor address headers, never an address', async () => {
  const app = createApp({ config: testConfig() })
  const res = await request(app).get('/api/health/visitor')
    .set('X-Forwarded-For', '198.51.100.7, 203.0.113.5').set('CF-Connecting-IP', '198.51.100.7')
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ viaCloudflare: true, matches: false, hops: 2, cloudflareAt: 2 })
  expect(JSON.stringify(res.body)).not.toMatch(/\d+\.\d+\.\d+\.\d+/)
  const right = await request(app).get('/api/health/visitor').set('X-Forwarded-For', '198.51.100.7').set('CF-Connecting-IP', '198.51.100.7')
  expect(right.body).toEqual({ viaCloudflare: true, matches: true, hops: 1, cloudflareAt: 1 })
  const plain = await request(app).get('/api/health/visitor')
  expect(plain.body).toEqual({ viaCloudflare: false, matches: false, hops: 0, cloudflareAt: null })
})
it('finds the Cloudflare address nearest the server when a visitor repeats it', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/health/visitor')
    .set('X-Forwarded-For', '198.51.100.7, 192.0.2.1, 198.51.100.7, 203.0.113.5').set('CF-Connecting-IP', '198.51.100.7')
  expect(res.body).toEqual({ viaCloudflare: true, matches: false, hops: 4, cloudflareAt: 2 })
})
it('answers unknown paths with JSON', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/nope')
  expect(res.status).toBe(404); expect(res.body).toEqual({ error: 'Not found.' })
})
