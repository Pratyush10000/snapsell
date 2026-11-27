import express from 'express'
import mongoose from 'mongoose'
import { requireAuth } from '../auth/requireAuth.js'
import { chatStartLimiter } from '../rateLimits.js'
import { Listing } from '../listings/listingModel.js'
import { Conversation } from './chatModels.js'

const LISTING_NOT_FOUND = { error: 'Listing not found.' }
const CONVERSATION_NOT_FOUND = { error: 'Conversation not found.' }

export async function findMine(id, me) {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) return null
  return Conversation.findOne({ _id: id, $or: [{ buyer: me }, { seller: me }] })
}

export function chatRoutes({ config, hub, log, now }) {
  const router = express.Router()
  const loggedIn = requireAuth(config.jwtSecret)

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

  router.get('/:id', loggedIn, async (req, res, next) => {
    try {
      const found = await findMine(req.params.id, req.userId)
      if (!found) return res.status(404).json(CONVERSATION_NOT_FOUND)
      const conversation = await Conversation.findById(found._id)
        .populate('listing', 'title deletedAt')
        .populate('buyer', 'name')
        .populate('seller', 'name')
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
