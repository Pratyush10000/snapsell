import { dbNameFromUri } from './db.js'

const requiredInProduction = [
  'MONGODB_URI',
  'JWT_SECRET',
  'CLIENT_ORIGIN',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'GROQ_API_KEY',
  'GROQ_MODEL',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
]

function cleanupLimit(value, fallback) {
  const text = String(value ?? '').trim()
  if (!/^\d+$/.test(text)) return fallback
  return Number(text)
}

export function loadConfig(env) {
  if (!env.JWT_SECRET) throw new Error('JWT_SECRET is missing')

  const isProduction = env.NODE_ENV === 'production'

  if (isProduction) {
    if (env.AI_MODE !== 'real') throw new Error('AI_MODE must be "real" in production')
    for (const name of requiredInProduction) {
      if (!env[name]) throw new Error(`${name} is missing`)
    }
    if (dbNameFromUri(env.MONGODB_URI.trim()) !== 'snapsell') {
      throw new Error('MONGODB_URI must use the database "snapsell" in production')
    }
    if (env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production')
  }

  const ownerUserId = (env.OWNER_USER_ID ?? '').trim().toLowerCase()
  if (ownerUserId && !/^[0-9a-f]{24}$/.test(ownerUserId)) {
    throw new Error('OWNER_USER_ID must be 24 hex characters')
  }

  return {
    nodeEnv: env.NODE_ENV || 'development',
    isProduction,
    commit: (env.RENDER_GIT_COMMIT ?? '').trim().slice(0, 7),
    port: Number(env.PORT) || 3000,
    mongoUri: env.MONGODB_URI || '',
    jwtSecret: env.JWT_SECRET,
    clientOrigin: env.CLIENT_ORIGIN || '',
    ownerUserId,
    aiMode: env.AI_MODE === 'real' ? 'real' : 'fake',
    gemini: { apiKey: env.GEMINI_API_KEY || '', model: env.GEMINI_MODEL || '' },
    groq: { apiKey: env.GROQ_API_KEY || '', model: env.GROQ_MODEL || 'qwen/qwen3.8-27b' },
    google: { clientId: (env.GOOGLE_CLIENT_ID ?? '').trim() },
    cloudinary: {
      cloudName: env.CLOUDINARY_CLOUD_NAME || '',
      apiKey: env.CLOUDINARY_API_KEY || '',
      apiSecret: env.CLOUDINARY_API_SECRET || '',
      folder: isProduction ? 'snapsell' : 'snapsell-dev',
    },
    limits: {
      sellerDailyPhotos: Number(env.SELLER_DAILY_PHOTOS) || 10,
      appDailyPhotos: Number(env.APP_DAILY_PHOTOS) || 60,
      sellerDailyCleanups: cleanupLimit(env.SELLER_DAILY_CLEANUPS, 2),
      appDailyCleanups: cleanupLimit(env.APP_DAILY_CLEANUPS, 3),
    },
  }
}
