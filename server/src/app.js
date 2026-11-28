import express from 'express'
import cors from 'cors'
import { authLimiter } from './rateLimits.js'
import { authRoutes } from './auth/authRoutes.js'
import { photoRoutes } from './photos/photoRoutes.js'
import { createCleanChecker } from './photos/cleanCheck.js'
import { listingRoutes } from './listings/listingRoutes.js'
import { chatRoutes } from './chat/chatRoutes.js'
import { CATEGORIES, CONDITIONS } from './listings/listingRules.js'
import { visitorCheck } from './visitorCheck.js'
import { trustRenderAndCloudflare } from './visitorAddress.js'
import { createGoogleVerifier } from './auth/googleVerifier.js'

export function createApp({ config, storage, aiRouter, countryOf, now = Date.now, checkCleanedPhoto = createCleanChecker(), chatHub = { sendToUser() {} }, log = (line) => console.log(line), schedule = setTimeout, verifyGoogleToken = config.google.clientId ? createGoogleVerifier(config.google.clientId) : null }) {
  const app = express()
  app.set('trust proxy', trustRenderAndCloudflare)
  app.use(cors({ origin: [config.clientOrigin] }))
  app.use(express.json({ limit: '20kb' }))

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, commit: config.commit || null })
  })

  app.get('/api/health/visitor', (req, res) => {
    res.json(visitorCheck({ ip: req.ip, forwardedFor: req.get('x-forwarded-for'), cloudflareIp: req.get('cf-connecting-ip') }))
  })

  app.use('/api/auth', authLimiter(), authRoutes(config, { verifyGoogleToken, log }))

  app.get('/api/lists', (req, res) => {
    res.json({ categories: CATEGORIES, conditions: CONDITIONS })
  })

  app.use('/api/photos', photoRoutes({ config, storage, aiRouter, countryOf, now, log, checkCleanedPhoto }))

  app.use('/api/listings', listingRoutes({ config, storage, log }))

  app.use('/api/conversations', chatRoutes({ config, hub: chatHub, log, now, schedule }))

  // Later tasks mount their routes here, above the two final handlers.

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found.' })
  })

  app.use((err, req, res, next) => {
    const status = err.status ?? err.statusCode
    if (Number.isInteger(status) && status >= 400 && status <= 499) {
      log(JSON.stringify({ event: 'bad_request', type: err.type ?? null, status }))
      return res.status(status).json({ error: 'Something went wrong.' })
    }
    log(
      JSON.stringify({
        event: 'server_error',
        name: err.name,
        message: String(err.message).slice(0, 300),
        stack: String(err.stack).slice(0, 2000),
      }),
    )
    res.status(500).json({ error: 'Something went wrong.' })
  })

  return app
}
