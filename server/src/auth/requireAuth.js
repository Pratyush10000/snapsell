import { verifyToken } from './tokens.js'

export function requireAuth(secret) {
  return (req, res, next) => {
    const header = req.get('Authorization') || ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : ''
    const result = token ? verifyToken(token, secret) : null
    if (!result) return res.status(401).json({ error: 'Please log in again.' })
    req.userId = result.userId
    next()
  }
}
