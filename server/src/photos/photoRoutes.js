import express from 'express'
import { requireAuth } from '../auth/requireAuth.js'
import { photoLimiter } from '../rateLimits.js'
import { geminiAllowedFor } from '../geo/country.js'
import { photoUpload, isJpeg, isFingerprint, isMode, hasOnlyPhotoFields } from './upload.js'
import { createPhotoReader } from './readPhoto.js'
import { createPhotoCleaner } from './cleanPhoto.js'

const BAD_UPLOAD = { error: 'Please upload a photo.' }

function replyFor(result) {
  switch (result.type) {
    case 'form': {
      const { analysisId, fields, blankFields, provider, photo, message } = result
      return [200, { analysisId, fields, blankFields, provider, photo, message }]
    }
    case 'items': {
      const { analysisId, provider, photo, items, message } = result
      return [200, { analysisId, mode: 'many', provider, photo, items, message }]
    }
    case 'busy':
      return [409, { error: 'This photo is still being read.' }]
    case 'refused':
      return [422, { error: "This photo can't be used." }]
    case 'limit':
      if (result.reason === 'seller') return [429, { error: "You've reached today's limit for new photos." }]
      return [429, { error: "SnapSell is a free demo and has used today's photo limit. Please try again tomorrow." }]
    default:
      return [502, { error: "We couldn't save your photo. Please try again." }]
  }
}

function cleanReplyFor(result) {
  switch (result.type) {
    case 'cleaned':
    case 'cached':
      return [200, { cleanPhoto: result.cleanPhoto }]
    case 'notFound':
      return [404, { error: 'Photo not found. Please upload it again.' }]
    case 'needsUpload':
      return [409, { error: 'Please upload the photo again.' }]
    case 'notAllowed':
      return [409, { error: 'Background removal works only for photos with one item.' }]
    case 'limit':
      return [429, { error: 'Background removal is used up for today. You can still post with the original photo.' }]
    default:
      return [422, { error: "Couldn't remove the background for this photo." }]
  }
}

export function photoRoutes({ config, storage, aiRouter, countryOf, now, log, checkCleanedPhoto }) {
  const router = express.Router()
  const reader = createPhotoReader({ storage, aiRouter, now, limits: config.limits, ownerUserId: config.ownerUserId, log })
  const cleaner = createPhotoCleaner({
    storage,
    checkCleanedPhoto,
    now,
    limits: config.limits,
    ownerUserId: config.ownerUserId,
  })

  function receiveUpload(req, res, next) {
    photoUpload(req, res, (err) => {
      if (!err) return next()
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'This photo is too big.' })
      res.status(400).json(BAD_UPLOAD)
    })
  }

  router.post('/read', requireAuth(config.jwtSecret), photoLimiter(), receiveUpload, async (req, res, next) => {
    try {
      const jpeg = req.file?.buffer
      const fingerprint = req.body?.fingerprint
      const mode = req.body?.mode ?? 'one'
      if (!isJpeg(jpeg) || !isFingerprint(fingerprint) || !hasOnlyPhotoFields(req.body) || !isMode(mode)) return res.status(400).json(BAD_UPLOAD)

      const country = countryOf(req.ip ?? '')
      const result = await reader.read({
        sellerId: req.userId,
        fingerprint,
        jpeg,
        geminiAllowed: geminiAllowedFor(country),
        mode,
      })

      const cloudflareIp = req.get('cf-connecting-ip')
      log(
        JSON.stringify({
          event: 'photo_read',
          result: result.type,
          mode,
          items: result.type === 'items' ? result.items.length : null,
          provider: result.type === 'form' || result.type === 'items' ? result.provider : null,
          cached: result.cached === true,
          country,
          ipMatchesCloudflare: cloudflareIp === undefined ? null : req.ip === cloudflareIp,
        }),
      )

      const [status, body] = replyFor(result)
      res.status(status).json(body)
    } catch (err) {
      next(err)
    }
  })

  router.post('/:analysisId/clean', requireAuth(config.jwtSecret), photoLimiter(), async (req, res, next) => {
    try {
      const result = await cleaner.clean({ sellerId: req.userId, analysisId: req.params.analysisId })
      log(JSON.stringify({ event: 'photo_clean', result: result.type, status: result.type === 'failed' ? (result.status ?? null) : null }))
      const [status, body] = cleanReplyFor(result)
      res.status(status).json(body)
    } catch (err) {
      next(err)
    }
  })

  return router
}
