import express from 'express'

export function createApp({ config, storage, aiRouter, countryOf, now = Date.now }) {
  const app = express()
  app.set('trust proxy', 1)
  app.use(express.json())

  app.get('/api/health', (req, res) => {
    res.json({ ok: true })
  })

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
