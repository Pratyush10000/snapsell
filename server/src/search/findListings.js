import { Listing } from '../listings/listingModel.js'

export async function findListingIds({ words, maxPrice, cheapestFirst, page, pageSize }) {
  const match = { deletedAt: null }
  if (maxPrice !== null) match.price = { $lte: maxPrice }
  if (words.length > 0) match.words = { $in: words }
  const order = words.length > 0 ? { hits: -1, nameHits: -1 } : {}
  Object.assign(order, cheapestFirst ? { price: 1 } : { createdAt: -1 }, { _id: -1 })
  const rows = await Listing.aggregate([
    { $match: match },
    ...(words.length > 0 ? [{ $addFields: {
      hits: { $size: { $setIntersection: ['$words', words] } },
      nameHits: { $size: { $setIntersection: [{ $ifNull: ['$nameWords', []] }, words] } },
    } }] : []),
    { $sort: order },
    { $skip: (page - 1) * pageSize },
    { $limit: pageSize + 1 },
    { $project: { _id: 1 } },
  ])
  return { ids: rows.slice(0, pageSize).map((row) => row._id), hasMore: rows.length > pageSize }
}
