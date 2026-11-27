import { PhotoAnalysis } from './photoAnalysisModel.js'
import { checkLimits } from './limits.js'
import { cleanSearchWords } from '../search/words.js'
import { checkAiAnswer, FIELDS, EMPTY_FIELDS } from '../listings/listingRules.js'

export const STALE_READING_MS = 120_000
const FAILED_MESSAGE = "We couldn't read this photo. Please fill in the details yourself."

export function createPhotoReader({ storage, aiRouter, now, limits, ownerUserId, log }) {
  function form(rec, message, cached = false) {
    return {
      type: 'form',
      analysisId: String(rec._id),
      fields: rec.answer ? rec.answer.toObject() : EMPTY_FIELDS,
      blankFields: rec.blankFields,
      provider: rec.provider,
      photo: storage.urls(rec.photo),
      message,
      cached,
    }
  }

  async function uploadInto(rec, jpeg) {
    try {
      rec.photo = await storage.upload(jpeg)
      rec.cleanedAt = null
      await rec.save()
      return true
    } catch (err) {
      log(JSON.stringify({ event: 'upload_failed', status: err?.http_code ?? null }))
      return false
    }
  }

  async function claim({ sellerId, fingerprint, rec }) {
    if (rec) {
      return await PhotoAnalysis.findOneAndUpdate(
        { _id: rec._id, status: rec.status, triedAt: rec.triedAt },
        { $set: { status: 'reading', triedAt: new Date(now()) }, $inc: { tries: 1 } },
        { returnDocument: 'after' },
      )
    }
    try {
      return await PhotoAnalysis.create({ seller: sellerId, fingerprint, status: 'reading', triedAt: new Date(now()) })
    } catch (err) {
      if (err.code === 11000) return null
      throw err
    }
  }

  async function read({ sellerId, fingerprint, jpeg, geminiAllowed }) {
    let claimed = null

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const rec = await PhotoAnalysis.findOne({ seller: sellerId, fingerprint })

      if (rec?.status === 'done') {
        if (!rec.photo) {
          if (!(await uploadInto(rec, jpeg))) return { type: 'uploadFailed' }
        }
        return form(rec, null, true)
      }
      if (rec?.status === 'refused') return { type: 'refused' }
      if (rec?.status === 'reading' && now() - rec.triedAt < STALE_READING_MS) return { type: 'busy' }

      const limit = await checkLimits({
        sellerId,
        ownerUserId,
        now: now(),
        sellerDailyPhotos: limits.sellerDailyPhotos,
        appDailyPhotos: limits.appDailyPhotos,
      })
      if (!limit.ok) return { type: 'limit', reason: limit.reason }

      claimed = await claim({ sellerId, fingerprint, rec })
      if (claimed) break
    }
    if (!claimed) return { type: 'busy' }

    if (!claimed.photo && !(await uploadInto(claimed, jpeg))) {
      claimed.status = 'failed'
      await claimed.save()
      return { type: 'uploadFailed' }
    }

    const result = await aiRouter.read(jpeg, { geminiAllowed })

    if (result.status === 'refused') {
      claimed.status = 'refused'
      await claimed.save()
      try {
        await storage.remove(claimed.photo.publicId)
        claimed.photo = null
        await claimed.save()
      } catch {
        log(JSON.stringify({ event: 'photo_remove_failed' }))
      }
      return { type: 'refused' }
    }

    if (result.status === 'failed') {
      claimed.status = 'failed'
      claimed.answer = null
      claimed.searchWords = []
      claimed.blankFields = FIELDS
      claimed.provider = null
      await claimed.save()
      return form(claimed, FAILED_MESSAGE)
    }

    const { fields, blankFields } = checkAiAnswer(result.raw)
    claimed.status = 'done'
    claimed.answer = fields
    claimed.searchWords = cleanSearchWords(result.raw?.searchWords)
    claimed.blankFields = blankFields
    claimed.provider = result.provider
    await claimed.save()
    return form(claimed, null)
  }

  return { read }
}
