import { it, expect, vi, afterEach } from 'vitest'
import { checkHealth, waitForServer } from './waking.js'

it('does not show the banner when the server answers quickly', async () => {
  const onWaking = vi.fn()
  await waitForServer({ check: async () => true, onWaking, delay: () => new Promise(() => {}) })
  expect(onWaking).not.toHaveBeenCalled()
})
it('shows the banner after 3 seconds and finishes when the server is up', async () => {
  vi.useFakeTimers()
  const answers = [false, false, true]; const onWaking = vi.fn()
  const done = waitForServer({ check: () => new Promise((r) => setTimeout(() => r(answers.shift()), 4000)), onWaking })
  await vi.advanceTimersByTimeAsync(3000); expect(onWaking).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(30_000); await done; vi.useRealTimers()
})
it('counts an HTML loading page as still waking', async () => {
  const html = async () => new Response('<html>Service waking up</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
  const err = async () => { throw new TypeError('network') }
  const ok = async () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } })
  expect(await checkHealth({ baseUrl: '', fetchFn: html })).toBe(false)
  expect(await checkHealth({ baseUrl: '', fetchFn: err })).toBe(false)
  expect(await checkHealth({ baseUrl: '', fetchFn: ok })).toBe(true)
})
it('asks for /api/health with exactly one slash, even with a trailing slash or no address', async () => {
  const fetchFn = vi.fn(async () => new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
  await checkHealth({ baseUrl: 'http://api/', fetchFn }); await checkHealth({ baseUrl: undefined, fetchFn })
  expect(fetchFn.mock.calls.map((call) => call[0])).toEqual(['http://api/api/health', '/api/health'])
})

afterEach(() => { vi.useRealTimers() })
it('stops checking when shouldStop turns true', async () => {
  let stop = false
  const check = vi.fn(async () => false)
  const delay = vi.fn(async () => { stop = true })
  await waitForServer({ check, onWaking: vi.fn(), delay, shouldStop: () => stop })
  expect(delay).toHaveBeenCalledOnce()
  expect(check).toHaveBeenCalledOnce()
})
it('leaves no timer running when the server answers quickly', async () => {
  vi.useFakeTimers()
  await waitForServer({ check: async () => true, onWaking: vi.fn() })
  expect(vi.getTimerCount()).toBe(0)
})
