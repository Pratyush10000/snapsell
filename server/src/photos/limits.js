import { PhotoAnalysis } from './photoAnalysisModel.js'

export const DAY_MS = 86_400_000

export async function checkLimits({ sellerId, ownerUserId, now, sellerDailyPhotos, appDailyPhotos }) {
  if (ownerUserId && String(sellerId) === ownerUserId) return { ok: true }

  const since = new Date(now - DAY_MS)

  const sellerCount = await PhotoAnalysis.countDocuments({ seller: sellerId, triedAt: { $gte: since } })
  if (sellerCount >= sellerDailyPhotos) return { ok: false, reason: 'seller' }

  const appFilter = { triedAt: { $gte: since } }
  if (ownerUserId) appFilter.seller = { $ne: ownerUserId }
  const appCount = await PhotoAnalysis.countDocuments(appFilter)
  if (appCount >= appDailyPhotos) return { ok: false, reason: 'app' }

  return { ok: true }
}
