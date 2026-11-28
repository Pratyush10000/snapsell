import { it, expect } from 'vitest'
import { closeUpCrop } from '../src/photos/closeUp.js'

const PHOTO = { publicId: 'p', version: 1, width: 1000, height: 750 }

it('adds a 10% margin and gives whole pixels', () =>
  expect(closeUpCrop([100, 200, 500, 600], PHOTO)).toEqual({ x: 160, y: 45, width: 480, height: 360 }))
it('keeps the close-up inside the photo', () => {
  expect(closeUpCrop([0, 0, 1000, 1000], PHOTO)).toEqual({ x: 0, y: 0, width: 1000, height: 750 })
  expect(closeUpCrop([900, 900, 1000, 1000], { ...PHOTO, height: 1000 })).toEqual({ x: 890, y: 890, width: 110, height: 110 })
})
it('gives no close-up when the shorter side would be under 48 pixels', () => {
  expect(closeUpCrop([0, 0, 40, 40], PHOTO)).toBeNull()
  expect(closeUpCrop([100, 100, 140, 140], { ...PHOTO, height: 1000 })).toEqual({ x: 96, y: 96, width: 48, height: 48 })
})
it('gives no close-up without a box or the photo size', () => {
  expect(closeUpCrop(null, PHOTO)).toBeNull()
  expect(closeUpCrop([100, 200, 500, 600], { publicId: 'p', version: 1 })).toBeNull()
  expect(closeUpCrop([100, 200, 500, 600], null)).toBeNull()
})
