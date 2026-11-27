export function createFakeCleanChecker({ results = [] } = {}) {
  const queue = [...results]
  const fn = async (url) => {
    fn.calls += 1
    fn.urls.push(url)
    const next = queue.length ? queue.shift() : { ok: true }
    return typeof next === 'function' ? await next() : next
  }
  fn.calls = 0
  fn.urls = []
  return fn
}
