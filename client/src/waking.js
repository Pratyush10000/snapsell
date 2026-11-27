export async function checkHealth({ baseUrl, fetchFn = fetch }) {
  const base = (baseUrl ?? '').replace(/\/+$/, '')
  try {
    const res = await fetchFn(`${base}/api/health`)
    const data = await res.json()
    return data?.ok === true
  } catch {
    return false
  }
}

export async function waitForServer({
  check,
  onWaking,
  delay = (ms) => new Promise((r) => setTimeout(r, ms)),
  firstWaitMs = 3000,
  retryMs = 3000,
  shouldStop = () => false,
}) {
  let timerId
  const timer = new Promise((r) => {
    timerId = setTimeout(() => r(false), firstWaitMs)
  })
  const firstAnswer = await Promise.race([check(), timer])
  clearTimeout(timerId)
  if (firstAnswer || shouldStop()) return
  onWaking()
  while (true) {
    if (shouldStop()) return
    await delay(retryMs)
    if (shouldStop()) return
    if (await check()) return
  }
}
