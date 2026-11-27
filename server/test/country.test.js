import { it, expect, vi } from 'vitest'
import { createCountryLookup, geminiAllowedFor } from '../src/geo/country.js'

it('allows Gemini only for the six listed countries', () => {
  for (const c of ['IN', 'US', 'CA', 'SG', 'AE', 'AU']) expect(geminiAllowedFor(c)).toBe(true)
  for (const c of ['GB', 'DE', 'CH', 'RE', 'AX', 'CN', 'RU', null]) expect(geminiAllowedFor(c)).toBe(false)
})
it('counts the owner’s own computer as India in development only', () => {
  const lookup = vi.fn(() => null)
  const dev = createCountryLookup({ isProduction: false, lookup })
  expect([dev('127.0.0.1'), dev('::1'), dev('::ffff:127.0.0.1')]).toEqual(['IN', 'IN', 'IN'])
  expect(createCountryLookup({ isProduction: true, lookup })('127.0.0.1')).toBeNull()
  expect(lookup).toHaveBeenCalledWith('127.0.0.1')
})
it('looks up real addresses with the bundled data', () =>
  expect(createCountryLookup({ isProduction: true })('8.8.8.8')).toBe('US'))
