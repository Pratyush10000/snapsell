export function createFakeCleanChecker({ results = [] } = {}) {
  const queue = [...results]
  const fn = async (url) => {
    fn.calls += 1
    fn.urls.push(url)
    return queue.length ? queue.shift() : { ok: true }
  }
  fn.calls = 0
  fn.urls = []
  return fn
}
