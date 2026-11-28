import { User } from './userModel.js'
import { PhotoAnalysis } from '../photos/photoAnalysisModel.js'
import { Listing } from '../listings/listingModel.js'
import { Conversation, Message } from '../chat/chatModels.js'

const GUEST_LIFETIME_MS = 24 * 3600_000

export async function removeOldGuests({ now, storage, log }) {
  const guests = await User.find({ isGuest: true, createdAt: { $lt: new Date(now() - GUEST_LIFETIME_MS) } })
  for (const guest of guests) {
    const records = await PhotoAnalysis.find({ seller: guest._id, photo: { $ne: null } }).lean()
    for (const record of records) {
      try {
        await storage.remove(record.photo.publicId)
      } catch {
        log(JSON.stringify({ event: 'guest_photo_remove_failed' }))
      }
    }
    await PhotoAnalysis.deleteMany({ seller: guest._id })
    await Listing.deleteMany({ seller: guest._id })
    const conversations = await Conversation.find({ $or: [{ buyer: guest._id }, { seller: guest._id }] }).select('_id').lean()
    const ids = conversations.map((c) => c._id)
    await Message.deleteMany({ conversation: { $in: ids } })
    await Conversation.deleteMany({ _id: { $in: ids } })
    await User.deleteOne({ _id: guest._id })
  }
  if (guests.length > 0) log(JSON.stringify({ event: 'guests_removed', count: guests.length }))
  return guests.length
}

export async function runGuestCleanup({ now, storage, log }) {
  try {
    await removeOldGuests({ now, storage, log })
  } catch {
    log(JSON.stringify({ event: 'guest_cleanup_failed' }))
  }
}
