import { User } from './userModel.js'
import { PhotoAnalysis } from '../photos/photoAnalysisModel.js'
import { Listing } from '../listings/listingModel.js'
import { Conversation, Message } from '../chat/chatModels.js'

const CLEAR_AFTER_MS = (24 * 60 + 5) * 60_000
const DELETE_AFTER_MS = 48 * 3600_000

async function removePhotos(guestId, storage) {
  const records = await PhotoAnalysis.find({ seller: guestId, photo: { $ne: null } }).select('photo').lean()
  for (const record of records) {
    try {
      await storage.remove(record.photo.publicId)
    } catch {
      return false
    }
  }
  return true
}

async function clearGuest(guestId, { time, storage, log }) {
  if (!(await removePhotos(guestId, storage))) {
    log(JSON.stringify({ event: 'guest_photo_remove_failed' }))
    return false
  }
  await PhotoAnalysis.updateMany({ seller: guestId }, { $set: { photo: null, answer: null, items: [], searchWords: [] } })
  await Listing.deleteMany({ seller: guestId })
  const conversations = await Conversation.find({ $or: [{ buyer: guestId }, { seller: guestId }] }).select('_id').lean()
  const ids = conversations.map((c) => c._id)
  await Message.deleteMany({ conversation: { $in: ids } })
  await Conversation.deleteMany({ _id: { $in: ids } })
  await User.updateOne({ _id: guestId }, { $set: { guestClearedAt: new Date(time) } })
  return true
}

async function deleteGuest(guestId) {
  await PhotoAnalysis.deleteMany({ seller: guestId })
  await User.deleteOne({ _id: guestId })
}

export async function removeOldGuests({ now, storage, log }) {
  const time = now()
  let cleared = 0
  const toClear = await User.find({ isGuest: true, guestClearedAt: null, createdAt: { $lt: new Date(time - CLEAR_AFTER_MS) } }).select('_id').lean()
  for (const { _id } of toClear) {
    try {
      if (await clearGuest(_id, { time, storage, log })) cleared += 1
    } catch {
      log(JSON.stringify({ event: 'guest_cleanup_failed' }))
    }
  }
  if (cleared > 0) log(JSON.stringify({ event: 'guests_removed', count: cleared }))
  const toDelete = await User.find({ isGuest: true, guestClearedAt: { $ne: null }, createdAt: { $lt: new Date(time - DELETE_AFTER_MS) } }).select('_id').lean()
  for (const { _id } of toDelete) {
    try {
      await deleteGuest(_id)
    } catch {
      log(JSON.stringify({ event: 'guest_cleanup_failed' }))
    }
  }
  return cleared
}

export async function runGuestCleanup({ now, storage, log }) {
  try {
    await removeOldGuests({ now, storage, log })
  } catch {
    log(JSON.stringify({ event: 'guest_cleanup_failed' }))
  }
}
