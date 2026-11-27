import geoip from 'geoip-country'

export const GEMINI_COUNTRIES = ['IN', 'US', 'CA', 'SG', 'AE', 'AU']

export function geminiAllowedFor(country) {
  return GEMINI_COUNTRIES.includes(country)
}

export function createCountryLookup({ isProduction, lookup = (ip) => geoip.lookup(ip)?.country ?? null }) {
  return (ip) => {
    const address = ip.replace(/^::ffff:/, '')
    if (!isProduction && (address === '127.0.0.1' || address === '::1')) return 'IN'
    return lookup(address)
  }
}
