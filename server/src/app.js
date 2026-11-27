import express from 'express'
import cors from 'cors'
import { authLimiter } from './rateLimits.js'
import { authRoutes } from './auth/authRoutes.js'
import { photoRoutes } from './photos/photoRoutes.js'
import { listingRoutes } from './listings/listingRoutes.js'
import { CATEGORIES, CONDITIONS } from './listings/listingRules.js'

export function createApp({ config, storage, aiRouter, countryOf, now = Date.now, log = (line) => console.log(line) }) {
  const app = express()
  app.set('trust proxy', 1)
  app.use(cors({ origin: [config.clientOrigin] }))
  app.use(express.json({ limit: '20kb' }))

  app.get('/api/health', (req, res) => {
    res.json({ ok: true })
  })

  app.use('/api/auth', authLimiter(), authRoutes(config))

  app.get('/api/lists', (req, res) => {
    res.json({ categories: CATEGORIES, conditions: CONDITIONS })
  })

  app.use('/api/photos', photoRoutes({ config, storage, aiRouter, countryOf, now, log }))

  app.use('/api/listings', listingRoutes({ config, storage, log }))

  // Later tasks mount their routes here, above the two final handlers.

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found.' })
  })

  app.use((err, req, res, next) => {
    console.error(err)
    res.status(500).json({ error: 'Something went wrong.' })
  })

  return app
}
