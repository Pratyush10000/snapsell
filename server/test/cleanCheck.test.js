import { it, expect, vi } from 'vitest'
import { createCleanChecker } from '../src/photos/cleanCheck.js'
import { createFakeCleanChecker } from './helpers/fakeCleanChecker.js'

const reply = (status, type = 'image/jpeg') => new Response('x', { status, headers: { 'content-type': type } })

it('says ok for an image', async () => {
  const fetchFn = vi.fn(async () => reply(200))
  expect(await createCleanChecker({ fetchFn })('https://x/clean')).toEqual({ ok: true })
  expect(fetchFn).toHaveBeenCalledOnce()
})

it('retries a 423 until the image is ready', async () => {
  const fetchFn = vi.fn().mockResolvedValueOnce(reply(423)).mockResolvedValueOnce(reply(200))
  const sleep = vi.fn(async () => {})
  expect(await createCleanChecker({ fetchFn, sleep })('u')).toEqual({ ok: true })
  expect(sleep).toHaveBeenCalledWith(3000)
  expect(fetchFn).toHaveBeenCalledTimes(2)
})

it('fails on an error status or a non-image reply', async () => {
  expect(await createCleanChecker({ fetchFn: async () => reply(401) })('u')).toEqual({ ok: false, status: 401 })
  expect(await createCleanChecker({ fetchFn: async () => reply(200, 'text/html') })('u')).toEqual({ ok: false, status: 200 })
})

it('fails without throwing on a network error, and stops retrying after the timeout', async () => {
  expect(await createCleanChecker({ fetchFn: async () => { throw new TypeError('net') } })('u')).toEqual({ ok: false, status: null })
  let t = 0
  const checker = createCleanChecker({ fetchFn: async () => reply(423), now: () => t, sleep: async (ms) => { t += ms }, timeoutMs: 30000 })
  expect(await checker('u')).toEqual({ ok: false, status: 423 })
})

it('gives each fetch the time left as its abort signal', async () => {
  let t = 0
  const signals = []
  const fetchFn = vi.fn(async (_url, options) => {
    signals.push(options.signal)
    return signals.length === 1 ? reply(423) : reply(200)
  })
  const spy = vi.spyOn(AbortSignal, 'timeout')
  await createCleanChecker({ fetchFn, now: () => t, sleep: async (ms) => { t += ms }, timeoutMs: 30000 })('u')
  expect(spy.mock.calls.map((c) => c[0])).toEqual([30000, 27000])
  expect(signals.every((s) => s instanceof AbortSignal)).toBe(true)
  spy.mockRestore()
})

it('fails with status null when the fetch is aborted by the timeout', async () => {
  const fetchFn = (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  expect(await createCleanChecker({ fetchFn, timeoutMs: 20 })('u')).toEqual({ ok: false, status: null })
})

it('fake checker returns queued results, then ok, and records calls', async () => {
  const fake = createFakeCleanChecker({ results: [{ ok: false, status: 401 }] })
  expect(await fake('a')).toEqual({ ok: false, status: 401 })
  expect(await fake('b')).toEqual({ ok: true })
  expect(fake.calls).toBe(2)
  expect(fake.urls).toEqual(['a', 'b'])
})
