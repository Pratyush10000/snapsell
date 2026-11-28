import { it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { testConfig } from './helpers/testConfig.js'

it('answers the health check', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/health')
  expect(res.status).toBe(200); expect(res.body).toEqual({ ok: true })
})
const visitor = (app, xff, cf) => {
  const r = request(app).get('/api/health/visitor')
  if (xff) r.set('X-Forwarded-For', xff)
  if (cf) r.set('CF-Connecting-IP', cf)
  return r
}
it('reads the visitor address three hops back, as on Render, and shows only the shape', async () => {
  const app = createApp({ config: testConfig() })
  const res = await visitor(app, '198.51.100.7, 172.70.0.1, 10.10.0.1', '198.51.100.7')
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ viaCloudflare: true, matches: true, hops: 3, cloudflareAt: 3 })
  expect(JSON.stringify(res.body)).not.toMatch(/\d+\.\d+\.\d+\.\d+/)
  expect((await visitor(app)).body).toEqual({ viaCloudflare: false, matches: false, hops: 0, cloudflareAt: null })
})
it('ignores an address a visitor adds in front', async () => {
  const res = await visitor(createApp({ config: testConfig() }), '192.0.2.1, 198.51.100.7, 172.70.0.1, 10.10.0.1', '198.51.100.7')
  expect(res.body).toEqual({ viaCloudflare: true, matches: true, hops: 4, cloudflareAt: 3 })
})
it('shows where the visitor really is if the host adds another hop', async () => {
  const res = await visitor(createApp({ config: testConfig() }), '198.51.100.7, 172.70.0.1, 10.10.0.1, 10.10.0.2', '198.51.100.7')
  expect(res.body).toEqual({ viaCloudflare: true, matches: false, hops: 4, cloudflareAt: 4 })
})
it('finds the Cloudflare address nearest the server when a visitor repeats it', async () => {
  const res = await visitor(createApp({ config: testConfig() }), '198.51.100.7, 192.0.2.1, 198.51.100.7, 172.70.0.1, 10.10.0.1', '198.51.100.7')
  expect(res.body).toEqual({ viaCloudflare: true, matches: true, hops: 5, cloudflareAt: 3 })
})
it('answers unknown paths with JSON', async () => {
  const res = await request(createApp({ config: testConfig() })).get('/api/nope')
  expect(res.status).toBe(404); expect(res.body).toEqual({ error: 'Not found.' })
})
