import { it, expect } from 'vitest'
import { checkItems, checkBox } from '../src/photos/items.js'

const LAMP = { box_2d: [100, 200, 500, 600], title: 'Brass table lamp', description: 'Works well.', category: 'Home & Kitchen', condition: 'Good', price: 400, searchWords: ['Lamp', 'light'] }
const LAMP_FIELDS = { title: 'Brass table lamp', description: 'Works well.', category: 'Home & Kitchen', condition: 'Good', price: 400 }

it('cleans each item with the listing rules and keeps its box and search words', () => {
  expect(checkItems({ items: [LAMP, { ...LAMP, category: 'Lights', price: -5 }] })).toEqual([
    { answer: LAMP_FIELDS, blankFields: [], searchWords: ['lamp', 'light'], box: [100, 200, 500, 600] },
    { answer: { ...LAMP_FIELDS, category: '', price: null }, blankFields: ['category', 'price'], searchWords: ['lamp', 'light'], box: [100, 200, 500, 600] },
  ])
})
it('drops every box when asked to', () => {
  const [kept] = checkItems({ items: [LAMP] }, { keepBoxes: false }); const [normal] = checkItems({ items: [LAMP] })
  expect(kept.box).toBeNull()
  expect(kept).toEqual({ ...normal, box: null })
})
it('keeps the first 10 items, after skipping non-objects and items with nothing usable', () => {
  const lamps = Array.from({ length: 12 }, (_, n) => ({ ...LAMP, title: `Lamp ${n + 1}` }))
  const result = checkItems({ items: [null, 'lamp', 7, [], { title: '', price: 'x' }, ...lamps] })
  expect(result).toHaveLength(10); expect(result[0].answer.title).toBe('Lamp 1'); expect(result[9].answer.title).toBe('Lamp 10')
})
it('gives no items when the answer has no items list', () => {
  for (const raw of [null, undefined, 'x', {}, { items: 'x' }, { items: {} }]) expect(checkItems(raw)).toEqual([])
})
it('keeps an item whose box is bad or missing, without the box', () => {
  expect(checkItems({ items: [{ ...LAMP, box_2d: 'top left' }] })[0].box).toBeNull()
  expect(checkItems({ items: [{ ...LAMP, box_2d: undefined }] })[0].box).toBeNull()
})
it('rounds a box to whole numbers', () => expect(checkBox([100.4, 200.6, 499.5, 600])).toEqual([100, 201, 500, 600]))
it('refuses boxes that are out of range, the wrong way round, the wrong length or not numbers', () => {
  for (const box of [[-1, 0, 10, 10], [0, 0, 10, 1001], [500, 200, 100, 600], [100, 600, 500, 200], [100, 200, 100, 600],
    [100, 200, 500], [1, 2, 3, 4, 5], ['100', '200', '500', '600'], [NaN, 0, 10, 10], [0, 0, Infinity, 10], null, undefined, {}, 'x'])
    expect(checkBox(box)).toBeNull()
})
