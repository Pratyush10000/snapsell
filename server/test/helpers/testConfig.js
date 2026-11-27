import { loadConfig } from '../../src/config.js'

export function testConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret',
    CLIENT_ORIGIN: 'http://localhost:5173',
    ...overrides,
  })
}
