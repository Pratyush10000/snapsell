import mongoose from 'mongoose'
import { PhotoAnalysis } from './photoAnalysisModel.js'
import { checkCleanupLimits } from './limits.js'

export function createPhotoCleaner({ storage, checkCleanedPhoto, now, limits, ownerUserId }) {
  async function clean({ sellerId, analysisId }) {
    if (!mongoose.isValidObjectId(analysisId)) return { type: 'notFound' }
    const rec = await PhotoAnalysis.findOne({ _id: analysisId, seller: sellerId })
    if (!rec) return { type: 'notFound' }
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
      { _id: rec._id, cleanedAt: null },
      { $set: { cleanedAt: at, lastCleanedAt: at }, $inc: { cleanups: 1 } },
      { returnDocument: 'after' },
    )
    return { type: updated ? 'cleaned' : 'cached', cleanPhoto }
  }

  return { clean }
}
