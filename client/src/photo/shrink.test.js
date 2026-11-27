import { it, expect } from 'vitest'
import { fitWithin } from './shrink.js'
it('fits the longest side into 1024 px and never enlarges', () => {
  expect(fitWithin(4000, 3000)).toEqual({ width: 1024, height: 768 })
  expect(fitWithin(3000, 4000)).toEqual({ width: 768, height: 1024 })
  expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
})
