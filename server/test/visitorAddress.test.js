import { describe, it, expect } from 'vitest'
import express from 'express'
import request from 'supertest'
import { isCloudflare, trustRenderAndCloudflare } from '../src/visitorAddress.js'

const visitorIp = async (xff) => {
  const app = express()
  app.set('trust proxy', trustRenderAndCloudflare)
  app.get('/ip', (req, res) => res.json({ ip: req.ip }))
  return (await request(app).get('/ip').set('X-Forwarded-For', xff)).body.ip
}

describe('trustRenderAndCloudflare', () => {
  it('reads the visitor Cloudflare hands over, behind Render\'s two machines', async () => {
    expect(await visitorIp('198.51.100.7, 172.70.0.1, 10.10.0.1')).toBe('198.51.100.7')
  })
  it('ignores an address the visitor writes in front', async () => {
    expect(await visitorIp('192.0.2.1, 198.51.100.7, 172.70.0.1, 10.10.0.1')).toBe('198.51.100.7')
  })
  it('still ignores it if Render removes a machine', async () => {
    expect(await visitorIp('192.0.2.1, 198.51.100.7, 172.70.0.1')).toBe('198.51.100.7')
  })
  it('uses the real sender when a request skips Cloudflare', async () => {
    expect(await visitorIp('192.0.2.1, 203.0.113.50, 10.10.0.1')).toBe('203.0.113.50')
  })
  it('falls back to a Render machine, never a written address, if Render adds a machine', async () => {
    expect(await visitorIp('198.51.100.7, 172.70.0.1, 10.10.0.1, 10.10.0.2')).toBe('10.10.0.1')
  })
  it('works for IPv6 visitors and Cloudflare\'s IPv6 addresses', async () => {
    expect(await visitorIp('2401:4900:1c2a::1, 2400:cb00:2049::1, 10.10.0.1')).toBe('2401:4900:1c2a::1')
  })
})

describe('isCloudflare', () => {
  it('knows Cloudflare\'s published ranges and nothing else', () => {
    for (const address of ['172.70.0.1', '104.16.0.1', '162.158.1.1', '2606:4700::1', '2a06:98c0:3600::103']) expect(isCloudflare(address)).toBe(true)
    for (const address of ['10.10.0.1', '198.51.100.7', '2401:4900:1c2a::1', 'junk', '']) expect(isCloudflare(address)).toBe(false)
  })
})
