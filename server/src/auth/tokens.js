import jwt from 'jsonwebtoken'

export function signToken(userId, secret, expiresIn = '7d') {
  return jwt.sign({ sub: userId }, secret, { algorithm: 'HS256', expiresIn })
}

export function verifyToken(token, secret) {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] })
    return { userId: payload.sub }
  } catch {
    return null
  }
}
