import express from 'express'
import mongoose from 'mongoose'
import { requireAuth } from '../auth/requireAuth.js'
import { chatStartLimiter, chatMessageLimiter } from '../rateLimits.js'
import { Listing } from '../listings/listingModel.js'
import { Conversation, Message } from './chatModels.js'
import { scamWarnings } from './scamCheck.js'
import { createDemoSeller } from './demoSeller.js'

const LISTING_NOT_FOUND = { error: 'Listing not found.' }
const CONVERSATION_NOT_FOUND = { error: 'Conversation not found.' }
const BAD_TEXT = { error: 'Please write a message (up to 1000 characters).' }
const PAGE_SIZE = 30
const LIST_SIZE = 50

export async function unreadTotal(userId) {
  const me = new mongoose.Types.ObjectId(userId)
  const [buyerSide, sellerSide] = await Promise.all([
    Conversation.aggregate([{ $match: { buyer: me } }, { $group: { _id: null, total: { $sum: '$buyerUnread' } } }]),
    Conversation.aggregate([{ $match: { seller: me } }, { $group: { _id: null, total: { $sum: '$sellerUnread' } } }]),
  ])
  return (buyerSide[0]?.total ?? 0) + (sellerSide[0]?.total ?? 0)
}

const warningsFor = (text, viewerIsBuyer) => scamWarnings(text).filter((code) => viewerIsBuyer || code !== 'pay_first')

const shapeMessage = (m, me, viewerIsBuyer) => ({
  id: m.id,
  text: m.text,
  mine: String(m.sender) === me,
  createdAt: m.createdAt.toISOString(),
  warnings: String(m.sender) === me ? [] : warningsFor(m.text, viewerIsBuyer),
})

export async function findMine(id, me) {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) return null
  return Conversation.findOne({ _id: id, $or: [{ buyer: me }, { seller: me }] })
}

export function chatRoutes({ config, hub, log, now, schedule = setTimeout }) {
  const router = express.Router()
  const loggedIn = requireAuth(config.jwtSecret)

  async function deliver(conversation, senderId, text) {
    const at = new Date(now())
    const saved = await Message.create({ conversation: conversation._id, sender: senderId, text, createdAt: at })
    const isBuyer = String(conversation.buyer) === senderId
    const other = String(isBuyer ? conversation.seller : conversation.buyer)
    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { lastMessageAt: at, lastMessageText: text.slice(0, 100) }, $inc: { [isBuyer ? 'sellerUnread' : 'buyerUnread']: 1 } },
    )
    log('{"event":"chat_message"}')
    const message = shapeMessage(saved, senderId, isBuyer)
    try {
      hub.sendToUser(senderId, 'message:new', { conversationId: conversation.id, message })
      hub.sendToUser(other, 'message:new', { conversationId: conversation.id, message: { ...message, mine: false, warnings: warningsFor(text, !isBuyer) } })
      hub.sendToUser(other, 'unread', { count: await unreadTotal(other) })
    } catch {
      log('{"event":"chat_push_failed"}')
    }
    return message
  }

  const demoSeller = createDemoSeller({ deliver, log, schedule })

  router.post('/', loggedIn, chatStartLimiter(), async (req, res, next) => {
    try {
      const listingId = req.body?.listingId
      if (typeof listingId !== 'string' || !mongoose.isValidObjectId(listingId)) return res.status(404).json(LISTING_NOT_FOUND)
      const listing = await Listing.findOne({ _id: listingId, deletedAt: null })
      if (!listing) return res.status(404).json(LISTING_NOT_FOUND)
      if (String(listing.seller) === req.userId) return res.status(400).json({ error: "You can't chat about your own listing." })
      const key = { listing: listing._id, buyer: req.userId }
      let conversation
      try {
        await Conversation.init()
        conversation = await Conversation.findOneAndUpdate(key, { $setOnInsert: { seller: listing.seller } }, { upsert: true, returnDocument: 'after' })
      } catch (err) {
        if (err.code !== 11000) throw err
        conversation = await Conversation.findOne(key)
      }
      res.json({ id: conversation.id })
    } catch (err) {
      next(err)
    }
  })

  router.get('/unread', loggedIn, async (req, res, next) => {
    try {
      res.json({ count: await unreadTotal(req.userId) })
    } catch (err) {
      next(err)
    }
  })

  router.get('/', loggedIn, async (req, res, next) => {
    try {
      const me = req.userId
      const found = await Conversation.find({ $or: [{ buyer: me }, { seller: me }], lastMessageAt: { $ne: null } })
        .sort({ lastMessageAt: -1, _id: -1 })
        .limit(LIST_SIZE)
        .populate('listing', 'title')
        .populate('buyer', 'name')
        .populate('seller', 'name')
      res.json({
        conversations: found.filter((c) => c.listing && c.buyer && c.seller).map((c) => {
          const isBuyer = String(c.buyer._id) === me
          return {
            id: c.id,
            listing: { id: c.listing.id, title: c.listing.title },
            otherName: isBuyer ? c.seller.name : c.buyer.name,
            lastMessageText: c.lastMessageText,
            lastMessageAt: c.lastMessageAt.toISOString(),
            unread: isBuyer ? c.buyerUnread : c.sellerUnread,
          }
        }),
      })
    } catch (err) {
      next(err)
    }
  })

  router.get('/:id/messages', loggedIn, async (req, res, next) => {
    try {
      const found = await findMine(req.params.id, req.userId)
      if (!found) return res.status(404).json(CONVERSATION_NOT_FOUND)
      const query = { conversation: found._id }
      const before = req.query.before
      if (typeof before === 'string' && mongoose.isValidObjectId(before)) query._id = { $lt: before }
      const rows = await Message.find(query).sort({ _id: -1 }).limit(PAGE_SIZE + 1)
      const hasMore = rows.length > PAGE_SIZE
      const messages = rows.slice(0, PAGE_SIZE).reverse().map((m) => shapeMessage(m, req.userId, String(found.buyer) === req.userId))
      res.json({ messages, hasMore })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/messages', loggedIn, chatMessageLimiter(), async (req, res, next) => {
    try {
      const me = req.userId
      const found = await findMine(req.params.id, me)
      if (!found) return res.status(404).json(CONVERSATION_NOT_FOUND)
      const raw = req.body?.text
      const text = typeof raw === 'string' ? raw.trim() : ''
      if (text.length < 1 || text.length > 1000) return res.status(400).json(BAD_TEXT)
      const message = await deliver(found, me, text)
      if (String(found.buyer) === me) await demoSeller.afterBuyerMessage(found)
      res.status(201).json({ message })
    } catch (err) {
      next(err)
    }
  })

  router.post('/:id/read', loggedIn, async (req, res, next) => {
    try {
      const me = req.userId
      const found = await findMine(req.params.id, me)
      if (!found) return res.status(404).json(CONVERSATION_NOT_FOUND)
      const side = String(found.buyer) === me ? 'buyerUnread' : 'sellerUnread'
      await Conversation.updateOne({ _id: found._id }, { $set: { [side]: 0 } })
      const count = await unreadTotal(me)
      hub.sendToUser(me, 'unread', { count })
      res.json({ count })
    } catch (err) {
      next(err)
    }
  })

  router.get('/:id', loggedIn, async (req, res, next) => {
    try {
      const found = await findMine(req.params.id, req.userId)
      if (!found) return res.status(404).json(CONVERSATION_NOT_FOUND)
      const conversation = await Conversation.findById(found._id)
        .populate('listing', 'title deletedAt')
        .populate('buyer', 'name')
        .populate('seller', 'name')
      if (!conversation.listing || !conversation.buyer || !conversation.seller) return res.status(404).json(CONVERSATION_NOT_FOUND)
      const isBuyer = String(conversation.buyer._id) === req.userId
      const listing = conversation.listing
      res.json({
        id: conversation.id,
        listing: { id: listing.id, title: listing.title, available: listing.deletedAt == null },
        otherName: isBuyer ? conversation.seller.name : conversation.buyer.name,
        role: isBuyer ? 'buyer' : 'seller',
      })
    } catch (err) {
      next(err)
    }
  })

  return router
}
