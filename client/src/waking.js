export async function checkHealth({ baseUrl, fetchFn = fetch }) {
  try {
    const res = await fetchFn(`${baseUrl}/api/health`)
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
}) {
  const timer = delay(firstWaitMs).then(() => false)
  if (!(await Promise.race([check(), timer]))) {
    onWaking()
    do {
      await delay(retryMs)
    } while (!(await check()))
  }
}
