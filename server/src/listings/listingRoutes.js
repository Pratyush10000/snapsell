import express from 'express'
import mongoose from 'mongoose'
import { requireAuth } from '../auth/requireAuth.js'
import { postLimiter, searchLimiter } from '../rateLimits.js'
import { PhotoAnalysis } from '../photos/photoAnalysisModel.js'
import { validatePostedFields, changedFields, keepsAiWords, EMPTY_FIELDS } from './listingRules.js'
import { Listing } from './listingModel.js'
import { closeUpCrop } from '../photos/closeUp.js'
import { listingWords } from '../search/listingWords.js'
import { parseQuery } from '../search/parseQuery.js'
import { findListingIds } from '../search/findListings.js'
import { listingPriceCheck, draftPriceCheck } from './priceCheck.js'

const PAGE_SIZE = 20
const NOT_FOUND = { error: 'Listing not found.' }

function pageNumber(value) {
  const page = Number(value)
  return Number.isSafeInteger(page) && page >= 1 && page <= 10000 ? page : 1
}

export function listingRoutes({ config, storage, log }) {
  const router = express.Router()
  const loggedIn = requireAuth(config.jwtSecret)

  function withRelations(query) {
    return query.populate('seller', 'name').populate('analysis', 'photo')
  }

  function toPublic(listing) {
    const photo = listing.analysis?.photo
    const crop = photo ? closeUpCrop(listing.photoBox, photo) : null
    let photoUrls = null
    if (photo) {
      if (crop) photoUrls = storage.cropUrls(photo, crop)
      else photoUrls = listing.cleanBackground ? storage.cleanUrls(photo) : storage.urls(photo)
    }
    return {
      id: listing.id,
      title: listing.title,
      description: listing.description,
      category: listing.category,
      condition: listing.condition,
      price: listing.price,
      sellerName: listing.seller?.name,
      sellerId: String(listing.seller?._id ?? listing.seller),
      photo: photoUrls,
      createdAt: listing.createdAt,
    }
  }

  router.get('/', searchLimiter(), async (req, res, next) => {
    try {
      const page = pageNumber(req.query.page)
      const q = typeof req.query.q === 'string' ? req.query.q : ''
      if (q.trim() !== '') {
        const understood = parseQuery(q)
        const { ids, hasMore } = await findListingIds({ ...understood, page, pageSize: PAGE_SIZE })
        const docs = await withRelations(Listing.find({ _id: { $in: ids } }))
        const byId = new Map(docs.map((doc) => [String(doc._id), doc]))
        const ordered = ids.map((id) => byId.get(String(id))).filter(Boolean)
        return res.json({ listings: ordered.map(toPublic), page, hasMore, understood })
      }
      const rows = await withRelations(Listing.find({ deletedAt: null }))
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE + 1)
      res.json({ listings: rows.slice(0, PAGE_SIZE).map(toPublic), page, hasMore: rows.length > PAGE_SIZE })
    } catch (err) {
      next(err)
    }
  })

  router.get('/mine', loggedIn, async (req, res, next) => {
    try {
      const rows = await withRelations(Listing.find({ seller: req.userId, deletedAt: null })).sort({ createdAt: -1 })
      res.json({ listings: rows.map(toPublic) })
    } catch (err) {
      next(err)
    }
  })

  router.get('/price-check', loggedIn, searchLimiter(), async (req, res, next) => {
    try {
      const text = (value) => (typeof value === 'string' ? value : '')
      const { analysisId, item } = req.query
      const record = mongoose.isValidObjectId(analysisId)
        ? await PhotoAnalysis.findOne({ _id: analysisId, seller: req.userId })
        : null
      if (!record) return res.status(404).json({ error: 'Photo not found. Please upload it again.' })
      let index = null
      if (record.mode === 'many') {
        index = typeof item === 'string' && /^\d+$/.test(item) ? Number(item) : -1
        if (!record.items[index]) return res.status(400).json({ error: 'Please choose an item from this photo.' })
      }
      res.json(await draftPriceCheck({
        record,
        item: index,
        title: text(req.query.title),
        category: text(req.query.category),
        sellerId: req.userId,
      }))
    } catch (err) {
      next(err)
    }
  })

  router.get('/:id', async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND)
      const listing = await withRelations(Listing.findOne({ _id: req.params.id, deletedAt: null }))
      if (!listing) return res.status(404).json(NOT_FOUND)
      let priceCheck = null
      try {
        priceCheck = await listingPriceCheck(listing)
      } catch {
        log(JSON.stringify({ event: 'price_check_failed' }))
      }
      res.json({ ...toPublic(listing), priceCheck })
    } catch (err) {
      next(err)
    }
  })

  async function postItem(req, res, record) {
    const index = req.body.item
    const item = Number.isInteger(index) ? record.items[index] : null
    if (!item) return res.status(400).json({ error: 'Please choose an item from this photo.' })
    if (req.body.cleanBackground === true) {
      return res.status(400).json({ error: 'Background removal works only for photos with one item.' })
    }
    const checked = validatePostedFields(req.body)
    if (!checked.ok) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: checked.errors })

    const changed = changedFields(item.answer ?? EMPTY_FIELDS, item.blankFields, checked.fields)
    const keepAiWords = keepsAiWords({ blankFields: item.blankFields, aiCategory: item.answer?.category, category: checked.fields.category })
    const crop = req.body.closeUp === true ? closeUpCrop(item.box, record.photo) : null
    try {
      const listing = await Listing.create({
        ...checked.fields,
        ...listingWords({ ...checked.fields, aiWords: keepAiWords ? item.searchWords ?? [] : [] }),
        seller: req.userId,
        analysis: record._id,
        item: index,
        photoBox: crop ? item.box : null,
        cleanBackground: false,
        aiSuggestion: {
          answer: item.answer,
          provider: record.provider,
          blankFields: item.blankFields,
          changedFields: changed,
        },
      })
      await listing.populate([{ path: 'seller', select: 'name' }, { path: 'analysis', select: 'photo' }])
      return res.status(201).json(toPublic(listing))
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'This item is already in a listing.' })
      throw err
    }
  }

  router.post('/', loggedIn, postLimiter(), async (req, res, next) => {
    try {
      const { analysisId } = req.body ?? {}
      const record = mongoose.isValidObjectId(analysisId)
        ? await PhotoAnalysis.findOne({ _id: analysisId, seller: req.userId })
        : null
      if (!record) return res.status(404).json({ error: 'Photo not found. Please upload it again.' })
      if (!['done', 'failed'].includes(record.status) || !record.photo) {
        return res.status(409).json({ error: 'Please upload the photo again.' })
      }

      if (record.mode === 'many') return await postItem(req, res, record)

      const cleanBackground = req.body.cleanBackground === true
      if (cleanBackground && !record.cleanedAt) {
        return res.status(409).json({ error: 'Please remove the background again.' })
      }

      const checked = validatePostedFields(req.body)
      if (!checked.ok) return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: checked.errors })

      const aiAnswer = record.answer ?? EMPTY_FIELDS
      const changed = changedFields(aiAnswer, record.blankFields, checked.fields)
      const keepAiWords = keepsAiWords({ blankFields: record.blankFields, aiCategory: aiAnswer.category, category: checked.fields.category })
      const listing = await Listing.create({
        ...checked.fields,
        ...listingWords({ ...checked.fields, aiWords: keepAiWords ? record.searchWords ?? [] : [] }),
        seller: req.userId,
        analysis: record._id,
        cleanBackground,
        aiSuggestion: {
          answer: record.answer,
          provider: record.provider,
          blankFields: record.blankFields,
          changedFields: changed,
        },
      })
      await listing.populate([{ path: 'seller', select: 'name' }, { path: 'analysis', select: 'photo' }])
      res.status(201).json(toPublic(listing))
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'This photo is already in a listing.' })
      next(err)
    }
  })

  router.delete('/:id', loggedIn, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json(NOT_FOUND)
      const listing = await Listing.findOne({ _id: req.params.id, deletedAt: null })
      if (!listing) return res.status(404).json(NOT_FOUND)
      if (String(listing.seller) !== req.userId) {
        return res.status(403).json({ error: 'You can only delete your own listings.' })
      }

      listing.deletedAt = new Date()
      await listing.save()

      if (await Listing.exists({ analysis: listing.analysis, deletedAt: null })) return res.status(204).end()

      const record = await PhotoAnalysis.findById(listing.analysis)
      if (record?.photo) {
        try {
          await storage.remove(record.photo.publicId)
          record.photo = null
          await record.save()
        } catch {
          log(JSON.stringify({ event: 'listing_photo_remove_failed' }))
        }
      }
      res.status(204).end()
    } catch (err) {
      next(err)
    }
  })

  return router
}
