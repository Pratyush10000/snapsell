import mongoose from 'mongoose'
import { loadConfig } from './config.js'
import { connectDb } from './db.js'
import { createApp } from './app.js'

const config = loadConfig(process.env)
await connectDb(config.mongoUri)
await mongoose.syncIndexes()
const app = createApp({ config })

app.listen(config.port, () => {
  console.log(`SnapSell server listening on port ${config.port}`)
})
