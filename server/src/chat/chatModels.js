import mongoose from 'mongoose'

const conversationSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    lastMessageAt: { type: Date, default: null },
    lastMessageText: { type: String, default: '' },
    buyerUnread: { type: Number, default: 0 },
    sellerUnread: { type: Number, default: 0 },
  },
  { timestamps: true },
)
conversationSchema.index({ listing: 1, buyer: 1 }, { unique: true })
conversationSchema.index({ buyer: 1, lastMessageAt: -1 })
conversationSchema.index({ seller: 1, lastMessageAt: -1 })

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, maxlength: [1000, 'Message is too long.'] },
  },
  { timestamps: true },
)
messageSchema.index({ conversation: 1, _id: -1 })

export const Conversation = mongoose.model('Conversation', conversationSchema)
export const Message = mongoose.model('Message', messageSchema)
