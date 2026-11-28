import { User } from '../auth/userModel.js'
import { SAMPLES_EMAIL } from '../seed/seedSamples.js'
import { Conversation, Message } from './chatModels.js'

export const DEMO_REPLY_DELAY_MS = 1500

export const DEMO_REPLIES = [
  "Hi! I'm SnapSell's demo seller, and these replies are automatic. Yes, it's still available.",
  "To show the scam warning, here is what a scammer might write: please send ₹500 advance on GPay first, and I'll keep it for you.",
  "That's the end of this demo chat. With a real seller, you'd keep talking here, live.",
]

export function createDemoSeller({ deliver, log, schedule = setTimeout, delayMs = DEMO_REPLY_DELAY_MS }) {
  const waiting = new Set()

  async function reply(conversationId, index) {
    try {
      const conversation = await Conversation.findById(conversationId)
      if (!conversation) return
      await deliver(conversation, String(conversation.seller), DEMO_REPLIES[index])
    } catch {
      log('{"event":"demo_reply_failed"}')
    } finally {
      waiting.delete(String(conversationId))
    }
  }

  async function afterBuyerMessage(conversation) {
    const key = String(conversation._id)
    if (waiting.has(key)) return
    waiting.add(key)
    try {
      const isDemo = await User.exists({ _id: conversation.seller, email: SAMPLES_EMAIL })
      const sent = isDemo ? await Message.countDocuments({ conversation: conversation._id, sender: conversation.seller }) : DEMO_REPLIES.length
      if (sent >= DEMO_REPLIES.length) {
        waiting.delete(key)
        return
      }
      schedule(() => reply(conversation._id, sent), delayMs)
    } catch {
      waiting.delete(key)
      log('{"event":"demo_reply_failed"}')
    }
  }

  return { afterBuyerMessage }
}
