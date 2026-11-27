import { it, expect, vi } from 'vitest'
import { createApi, errorMessage } from './api.js'

const json = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
it('sends the token in the Authorization header', async () => {
  const fetchFn = vi.fn(json(200, { ok: true }))
  await createApi({ baseUrl: 'http://api', getToken: () => 't1', onUnauthorized: vi.fn(), fetchFn }).get('/api/x')
  expect(fetchFn.mock.calls[0][0]).toBe('http://api/api/x')
  expect(new Headers(fetchFn.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer t1')
})
it('joins the address with exactly one slash, even with a trailing slash or no address', async () => {
  const fetchFn = vi.fn(json(200, { ok: true }))
  await createApi({ baseUrl: 'http://api/', getToken: () => null, onUnauthorized: vi.fn(), fetchFn }).get('/api/x')
  await createApi({ baseUrl: undefined, getToken: () => null, onUnauthorized: vi.fn(), fetchFn }).get('/api/x')
  expect(fetchFn.mock.calls.map((call) => call[0])).toEqual(['http://api/api/x', '/api/x'])
})
it('logs out on a 401 when a token was sent', async () => {
  const onUnauthorized = vi.fn()
  await createApi({ baseUrl: '', getToken: () => 't1', onUnauthorized, fetchFn: json(401, { error: 'Please log in again.' }) }).get('/x')
  expect(onUnauthorized).toHaveBeenCalledOnce()
})
it('does not log out on a 401 from log-in, so its message can show', async () => {
  const onUnauthorized = vi.fn()
  const r = await createApi({ baseUrl: '', getToken: () => 't1', onUnauthorized, fetchFn: json(401, { error: 'Email or password is wrong.' }) })
    .post('/api/auth/login', { email: 'a@b.co', password: 'wrong-password' })
  expect(onUnauthorized).not.toHaveBeenCalled()
  expect(r).toEqual({ ok: false, status: 401, data: { error: 'Email or password is wrong.' } })
})
it('returns data null for a reply that is not JSON', async () => {
  const fetchFn = async () => new Response('<html>loading</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
  expect(await createApi({ baseUrl: '', getToken: () => null, onUnauthorized: vi.fn(), fetchFn }).get('/x')).toEqual({ ok: false, status: 200, data: null })
})
it('treats an empty 204 reply as ok', async () => {
  const fetchFn = async () => new Response(null, { status: 204 })
  expect(await createApi({ baseUrl: '', getToken: () => null, onUnauthorized: vi.fn(), fetchFn }).del('/x')).toEqual({ ok: true, status: 204, data: null })
})
it('turns a network error into status 0 with a friendly message', async () => {
  const r = await createApi({ baseUrl: '', getToken: () => null, onUnauthorized: vi.fn(), fetchFn: async () => { throw new TypeError('fail') } }).get('/x')
  expect(r).toEqual({ ok: false, status: 0, data: null }); expect(errorMessage(r)).toBe("Can't reach the server. Please try again.")
})
