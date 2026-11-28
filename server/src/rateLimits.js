import { rateLimit } from 'express-rate-limit'

const message = { error: 'Too many tries. Please wait a few minutes.' }

function makeLimiter(minutes, max) {
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    limit: max,
    message,
    standardHeaders: true,
    legacyHeaders: false,
  })
}

export const authLimiter = () => makeLimiter(15, 20)
export const demoLimiter = () => makeLimiter(60, 10)
export const photoLimiter = () => makeLimiter(10, 20)
export const postLimiter = () => makeLimiter(10, 20)
export const chatStartLimiter = () => makeLimiter(10, 20)
export const chatMessageLimiter = () => makeLimiter(1, 30)
export const searchLimiter = () => makeLimiter(1, 120)
