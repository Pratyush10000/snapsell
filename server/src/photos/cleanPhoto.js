import mongoose from 'mongoose'
import { PhotoAnalysis } from './photoAnalysisModel.js'
import { checkCleanupLimits } from './limits.js'

export function createPhotoCleaner({ storage, checkCleanedPhoto, now, limits, ownerUserId }) {
  let turn = Promise.resolve()
  function oneAtATime(work) {
    const result = turn.then(work)
    turn = result.catch(() => {})
    return result
  }

  async function cleanNow({ sellerId, analysisId }) {
    if (!mongoose.isValidObjectId(analysisId)) return { type: 'notFound' }
    const rec = await PhotoAnalysis.findOne({ _id: analysisId, seller: sellerId })
    if (!rec) return { type: 'notFound' }
    if (rec.mode === 'many') return { type: 'notAllowed' }
    if ((rec.status !== 'done' && rec.status !== 'failed') || !rec.photo) return { type: 'needsUpload' }

    const cleanPhoto = storage.cleanUrls(rec.photo)
    if (rec.cleanedAt) return { type: 'cached', cleanPhoto }

    const limit = await checkCleanupLimits({
      sellerId,
      ownerUserId,
      now: now(),
      sellerDailyCleanups: limits.sellerDailyCleanups,
      appDailyCleanups: limits.appDailyCleanups,
    })
    if (!limit.ok) return { type: 'limit', reason: limit.reason }

    const check = await checkCleanedPhoto(cleanPhoto.thumbUrl)
    if (!check.ok) return { type: 'failed', status: check.status }

    const at = new Date(now())
    const updated = await PhotoAnalysis.findOneAndUpdate(
      { _id: rec._id, cleanedAt: null, 'photo.publicId': rec.photo.publicId },
      { $set: { cleanedAt: at, lastCleanedAt: at }, $inc: { cleanups: 1 } },
      { returnDocument: 'after' },
    )
    if (!updated) return { type: 'needsUpload' }
    return { type: 'cleaned', cleanPhoto }
  }

  function clean(args) {
    return oneAtATime(() => cleanNow(args))
  }

  return { clean }
}
