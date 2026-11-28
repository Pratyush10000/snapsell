import mongoose from 'mongoose'
import { loadConfig } from '../src/config.js'
import { connectDb, dbNameFromUri } from '../src/db.js'
import { Listing } from '../src/listings/listingModel.js'
import { fieldsKept } from '../src/measure/score.js'

const config = loadConfig({ ...process.env, NODE_ENV: 'development' })

await connectDb(config.mongoUri)
console.log(`Database: ${dbNameFromUri(config.mongoUri)}`)
try {
  const listings = await Listing.find({ deletedAt: null }).select('aiSuggestion').lean()
  const { fields, overall } = fieldsKept(listings)
  for (const f of fields) {
    console.log(`${f.field}: ${f.kept} of ${f.filled} kept (${f.percent}%)`)
  }
  console.log(`overall: ${overall.kept} of ${overall.filled} kept (${overall.percent}%)`)
} finally {
  await mongoose.disconnect()
}
