import mongoose from 'mongoose'
import { PhotoAnalysis } from './photoAnalysisModel.js'

export const DAY_MS = 86_400_000

async function sumTries(match) {
  const [row] = await PhotoAnalysis.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: '$tries' } } },
  ])
  return row ? row.total : 0
}

export async function checkLimits({ sellerId, ownerUserId, now, sellerDailyPhotos, appDailyPhotos }) {
  if (ownerUserId && String(sellerId) === ownerUserId) return { ok: true }

  const since = new Date(now - DAY_MS)

  const sellerTries = await sumTries({ seller: new mongoose.Types.ObjectId(sellerId), triedAt: { $gte: since } })
  if (sellerTries >= sellerDailyPhotos) return { ok: false, reason: 'seller' }

  const appMatch = { triedAt: { $gte: since } }
  if (ownerUserId) appMatch.seller = { $ne: new mongoose.Types.ObjectId(ownerUserId) }
  const appTries = await sumTries(appMatch)
  if (appTries >= appDailyPhotos) return { ok: false, reason: 'app' }

  return { ok: true }
}
