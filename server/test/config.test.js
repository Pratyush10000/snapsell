import { describe, it, expect } from 'vitest'
import { loadConfig } from '../src/config.js'

const live = { NODE_ENV: 'production', AI_MODE: 'real', MONGODB_URI: 'mongodb+srv://u:p@c.mongodb.net/snapsell',
  JWT_SECRET: 'x'.repeat(40), CLIENT_ORIGIN: 'https://snapsell.vercel.app', GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gm',
  GROQ_API_KEY: 'q', GROQ_MODEL: 'qwen/qwen3.8-27b', CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' }

describe('loadConfig', () => {
  it('uses safe defaults in development', () => {
    expect(loadConfig({ JWT_SECRET: 'dev' })).toMatchObject({ isProduction: false, port: 3000, aiMode: 'fake',
      ownerUserId: '', cloudinary: { folder: 'snapsell-dev' }, groq: { model: 'qwen/qwen3.8-27b' },
      limits: { sellerDailyPhotos: 10, appDailyPhotos: 60 } })
  })
  it('reads the Google client ID, and leaves Google sign-in off without one', () => {
    expect(loadConfig({ JWT_SECRET: 'dev' }).google).toEqual({ clientId: '' })
    expect(loadConfig({ JWT_SECRET: 'dev', GOOGLE_CLIENT_ID: ' 123-abc.apps.googleusercontent.com ' }).google)
      .toEqual({ clientId: '123-abc.apps.googleusercontent.com' })
    expect(loadConfig(live).google).toEqual({ clientId: '' })
  })
  it('always needs a JWT secret', () => expect(() => loadConfig({})).toThrow('JWT_SECRET'))
  it('refuses the fake AI in production', () =>
    expect(() => loadConfig({ ...live, AI_MODE: 'fake' })).toThrow('AI_MODE must be "real" in production'))
  it('names a missing production setting', () => {
    const { GEMINI_API_KEY, ...rest } = live
    expect(() => loadConfig(rest)).toThrow('GEMINI_API_KEY')
  })
  it('wants a JWT secret of at least 32 characters in production', () =>
    expect(() => loadConfig({ ...live, JWT_SECRET: 'short' })).toThrow('JWT_SECRET'))
  it('refuses any database but snapsell in production', () => {
    const hosts = 'mongodb://u:p@a.mongodb.net:27017,b.mongodb.net:27017,c.mongodb.net:27017'
    const options = '?ssl=true&replicaSet=atlas-x&authSource=admin'
    for (const uri of ['mongodb+srv://u:p@c.mongodb.net/snapsell_dev?retryWrites=true', `${hosts}/snapsell_dev${options}`,
      'mongodb+srv://u:p@c.mongodb.net/snapsell_test', 'mongodb+srv://u:p@c.mongodb.net/Snapsell', 'mongodb+srv://u:p@c.mongodb.net/']) {
      expect(() => loadConfig({ ...live, MONGODB_URI: uri })).toThrow('MONGODB_URI must use the database "snapsell" in production')
    }
    expect(loadConfig({ ...live, MONGODB_URI: `${hosts}/snapsell${options}` }).mongoUri).toBe(`${hosts}/snapsell${options}`)
    expect(loadConfig({ ...live, MONGODB_URI: 'mongodb+srv://u:p@c.mongodb.net/snapsell?retryWrites=true&w=majority' }).isProduction).toBe(true)
    expect(loadConfig({ ...live, MONGODB_URI: 'mongodb+srv://u:p@c.mongodb.net/snapsell \n' }).isProduction).toBe(true)
  })
  it('allows other databases outside production', () =>
    expect(loadConfig({ JWT_SECRET: 'dev', MONGODB_URI: 'mongodb+srv://u:p@c.mongodb.net/snapsell_dev' }).mongoUri)
      .toBe('mongodb+srv://u:p@c.mongodb.net/snapsell_dev'))
  it('uses the live photo folder in production', () =>
    expect(loadConfig(live)).toMatchObject({ isProduction: true, cloudinary: { folder: 'snapsell' } }))
  it('trims the owner ID and makes it lower case', () =>
    expect(loadConfig({ JWT_SECRET: 'dev', OWNER_USER_ID: '  64AbCdEf0123456789aBcDeF  ' }).ownerUserId).toBe('64abcdef0123456789abcdef'))
  it('refuses an owner ID that is not 24 hex characters, in every environment', () => {
    const wrong = 'ObjectId("64abcdef0123456789abcdef")'
    expect(() => loadConfig({ JWT_SECRET: 'dev', OWNER_USER_ID: wrong })).toThrow('OWNER_USER_ID must be 24 hex characters')
    expect(() => loadConfig({ ...live, OWNER_USER_ID: wrong })).toThrow('OWNER_USER_ID must be 24 hex characters')
  })
  it('allows an empty owner ID', () => expect(loadConfig({ JWT_SECRET: 'dev', OWNER_USER_ID: '' }).ownerUserId).toBe(''))
  it('reads the clean-up limits with defaults', () => {
    expect(loadConfig({ JWT_SECRET: 'dev' }).limits).toMatchObject({ sellerDailyCleanups: 2, appDailyCleanups: 3 })
    expect(loadConfig({ JWT_SECRET: 'dev', SELLER_DAILY_CLEANUPS: '5', APP_DAILY_CLEANUPS: '9' }).limits)
      .toMatchObject({ sellerDailyCleanups: 5, appDailyCleanups: 9 })
  })
  it('lets 0 turn background removal off and falls back to the defaults for bad values', () => {
    const limits = (v) => loadConfig({ JWT_SECRET: 'dev', SELLER_DAILY_CLEANUPS: v, APP_DAILY_CLEANUPS: v }).limits
    expect(limits('0')).toMatchObject({ sellerDailyCleanups: 0, appDailyCleanups: 0 })
    for (const bad of ['', '-1', '1.5', 'abc', undefined]) {
      expect(limits(bad)).toMatchObject({ sellerDailyCleanups: 2, appDailyCleanups: 3 })
    }
  })
})
