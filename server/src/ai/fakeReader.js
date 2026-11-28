export const FAKE_ANSWER = {
  title: 'Sample item',
  description: 'A sample description from the fake AI.',
  category: 'Other',
  condition: 'Good',
  price: 500,
}

export const FAKE_MANY_ANSWER = {
  items: [
    { box_2d: [150, 100, 650, 400], title: 'Sample table lamp', description: 'A sample lamp from the fake AI.', category: 'Home & Kitchen', condition: 'Good', price: 400, searchWords: ['lamp'] },
    { box_2d: [200, 450, 700, 700], title: 'Sample set of books', description: 'Sample books from the fake AI.', category: 'Books & Stationery', condition: 'Good', price: 300, searchWords: ['books'] },
    { box_2d: [250, 750, 600, 950], title: 'Sample wall clock', description: 'A sample clock from the fake AI.', category: 'Home & Kitchen', condition: 'Like new', price: 250, searchWords: ['clock'] },
  ],
}

export function createFakeReader({ name = 'fake', results = [] } = {}) {
  const queue = [...results]
  const reader = {
    name,
    calls: 0,
    jobs: [],
    async read(jpeg, job) {
      reader.calls += 1
      reader.jobs.push(job?.name ?? null)
      const next = queue.length > 0 ? queue.shift() : { kind: 'answer', raw: job?.name === 'many' ? FAKE_MANY_ANSWER : FAKE_ANSWER }
      return await next
    },
  }
  return reader
}
