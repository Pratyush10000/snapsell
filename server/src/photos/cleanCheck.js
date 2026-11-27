export function createCleanChecker({
  fetchFn = fetch,
  timeoutMs = 30000,
  retryMs = 3000,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  return async function checkCleanedPhoto(url) {
    const deadline = now() + timeoutMs
    try {
      for (;;) {
        const timeLeft = deadline - now()
        const res = await fetchFn(url, { signal: AbortSignal.timeout(Math.max(1, timeLeft)) })
        await res.body?.cancel()
        const type = res.headers.get('content-type') || ''
        if (res.status === 200 && type.startsWith('image/')) return { ok: true }
        if (res.status !== 423) return { ok: false, status: res.status }
        if (now() + retryMs > deadline) return { ok: false, status: 423 }
        await sleep(retryMs)
      }
    } catch {
      return { ok: false, status: null }
    }
  }
}
