export const FAKE_ANSWER = {
  title: 'Sample item',
  description: 'A sample description from the fake AI.',
  category: 'Other',
  condition: 'Good',
  price: 500,
}

export function createFakeReader({ name = 'fake', results = [] } = {}) {
  const queue = [...results]
  const reader = {
    name,
    calls: 0,
    async read() {
      reader.calls += 1
      const next = queue.length > 0 ? queue.shift() : { kind: 'answer', raw: FAKE_ANSWER }
      return await next
    },
  }
  return reader
}
