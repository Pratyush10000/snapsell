import { it, expect } from 'vitest'
import { formatPrice } from './formatPrice.js'
it('formats rupees the Indian way', () => {
  expect(formatPrice(1500)).toBe('₹1,500'); expect(formatPrice(1000000)).toBe('₹10,00,000'); expect(formatPrice(0)).toBe('₹0')
})
