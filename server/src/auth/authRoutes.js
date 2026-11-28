import express from 'express'
import bcrypt from 'bcrypt'
import { randomBytes, randomInt } from 'node:crypto'
import { User } from './userModel.js'
import { signToken } from './tokens.js'
import { demoLimiter } from '../rateLimits.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function checkSignup({ name, email, password, isAdult }) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 60) return 'Please enter your name.'
  if (typeof email !== 'string' || email.trim().length > 254 || !EMAIL_PATTERN.test(email.trim())) return 'Please enter a valid email.'
  if (email.trim().toLowerCase().endsWith('.invalid')) return 'Please enter a valid email.'
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.'
  if (isAdult !== true) return 'You must be 18 or older to use SnapSell.'
  return null
}

const GOOGLE_REFUSALS = /^(Wrong recipient|Invalid issuer|Token used too late|Token used too early|Invalid token signature|No pem found|Wrong number of segments|Failed to retrieve verification certificates)/

function googleName({ given_name: given, name }) {
  const found = [given, name].find((value) => typeof value === 'string' && value.trim())
  return found ? found.trim().slice(0, 60) : `Seller ${String(randomInt(0, 10000)).padStart(4, '0')}`
}

export function authRoutes(config, { verifyGoogleToken = null, log = () => {} } = {}) {
  const router = express.Router()

  function sessionFor(user) {
    return {
      token: signToken(String(user._id), config.jwtSecret),
      user: { id: String(user._id), name: user.name },
    }
  }

  router.post('/signup', async (req, res, next) => {
    try {
      const problem = checkSignup(req.body ?? {})
      if (problem) return res.status(400).json({ error: problem })

      const { name, email, password } = req.body
      const passwordHash = await bcrypt.hash(password, 10)
      const user = await User.create({ name, email, passwordHash, isAdult: true })
      res.status(201).json(sessionFor(user))
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ error: 'An account with this email already exists.' })
      }
      next(err)
    }
  })

  router.post('/login', async (req, res, next) => {
    try {
      const { email, password } = req.body ?? {}
      const wrong = () => res.status(401).json({ error: 'Email or password is wrong.' })
      if (typeof email !== 'string' || typeof password !== 'string') return wrong()

      const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash')
      if (!user) return wrong()
      if (!(await bcrypt.compare(password, user.passwordHash))) return wrong()
      res.json(sessionFor(user))
    } catch (err) {
      next(err)
    }
  })

  router.post('/google', async (req, res, next) => {
    const taken = () => res.status(409).json({ error: 'An account with this email already exists. Log in with your password.' })
    const refused = (reason) => {
      log(JSON.stringify({ event: 'google_sign_in_refused', reason }))
      return res.status(401).json({ error: 'Google sign-in did not work. Please try again.' })
    }
    let google = null
    try {
      if (!verifyGoogleToken) return res.status(404).json({ error: 'Google sign-in is not set up.' })
      const { credential, isAdult } = req.body ?? {}
      if (typeof credential !== 'string' || !credential || credential.length > 4096) return refused('no token')

      try {
        google = await verifyGoogleToken(credential)
      } catch (err) {
        return refused(GOOGLE_REFUSALS.exec(String(err?.message))?.[1] ?? 'other')
      }
      if (!google?.sub || google.email_verified !== true || typeof google.email !== 'string') return refused('email not verified')

      const returning = await User.findOne({ googleId: google.sub })
      if (returning) return res.json(sessionFor(returning))

      const email = google.email.trim().toLowerCase()
      if (await User.exists({ email })) return taken()

      if (isAdult !== true) return res.status(400).json({ error: 'You must be 18 or older to use SnapSell.' })
      const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10)
      const user = await User.create({ name: googleName(google), email, googleId: google.sub, passwordHash, isAdult: true })
      res.status(201).json(sessionFor(user))
    } catch (err) {
      if (err.code !== 11000) return next(err)
      try {
        const winner = google?.sub ? await User.findOne({ googleId: google.sub }) : null
        return winner ? res.json(sessionFor(winner)) : taken()
      } catch (again) {
        next(again)
      }
    }
  })

  router.post('/demo', demoLimiter(), async (req, res, next) => {
    try {
      const name = `Guest ${String(randomInt(0, 10000)).padStart(4, '0')}`
      const email = `guest-${randomBytes(8).toString('hex')}@demo.snapsell.invalid`
      const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10)
      const user = await User.create({ name, email, passwordHash, isAdult: true, isGuest: true })
      res.status(201).json({
        token: signToken(String(user._id), config.jwtSecret, '24h'),
        user: { id: String(user._id), name: user.name, guest: true },
      })
    } catch (err) {
      next(err)
    }
  })

  return router
}
