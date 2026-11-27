import { it, expect } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { requireAuth } from '../src/auth/requireAuth.js'
import { signToken } from '../src/auth/tokens.js'

const app = express().get('/me', requireAuth('s'), (req, res) => res.json({ userId: req.userId }))
it('lets a valid token through', async () => {
  const res = await request(app).get('/me').set('Authorization', `Bearer ${signToken('u1', 's')}`)
  expect(res.body).toEqual({ userId: 'u1' })
})
it.each([
  ['no token', undefined],
  ['a bad token', 'Bearer nonsense'],
  ['an expired token', `Bearer ${jwt.sign({ sub: 'u1' }, 's', { expiresIn: -10 })}`],
])('refuses %s', async (_, header) => {
  const req = request(app).get('/me'); if (header) req.set('Authorization', header)
  const res = await req
  expect(res.status).toBe(401); expect(res.body).toEqual({ error: 'Please log in again.' })
})
