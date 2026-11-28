import mongoose from 'mongoose'
import { loadConfig } from './config.js'
import { connectDb } from './db.js'
import { createApp } from './app.js'
import { fillMissingModes } from './photos/photoAnalysisModel.js'
import { fillMissingWords } from './search/listingWords.js'
import { createGeminiReader } from './ai/geminiReader.js'
import { createGroqReader } from './ai/groqReader.js'
import { createFakeReader } from './ai/fakeReader.js'
import { createAiRouter } from './ai/aiRouter.js'
import { createCloudinaryStorage } from './storage/cloudinaryStorage.js'
import { createCountryLookup } from './geo/country.js'
import { createChatHub } from './chat/chatHub.js'
import { runGuestCleanup } from './auth/removeOldGuests.js'
import { runSampleSeed } from './seed/seedSamples.js'

const config = loadConfig(process.env)
await connectDb(config.mongoUri)
await mongoose.syncIndexes()
await fillMissingModes()
await fillMissingWords()

const log = (line) => console.log(line)
const gemini = config.aiMode === 'real' ? createGeminiReader(config.gemini) : createFakeReader({ name: 'fake' })
const groq = config.aiMode === 'real' ? createGroqReader(config.groq) : createFakeReader({ name: 'fake' })
const aiRouter = createAiRouter({ gemini, groq, now: Date.now, log })
const storage = createCloudinaryStorage(config.cloudinary)
setInterval(() => runGuestCleanup({ now: Date.now, storage, log }), 60 * 60 * 1000).unref()
const countryOf = createCountryLookup({ isProduction: config.isProduction })

const chatHub = createChatHub({ jwtSecret: config.jwtSecret, clientOrigin: config.clientOrigin })
const app = createApp({ config, storage, aiRouter, countryOf, log, chatHub })

const server = app.listen(config.port, () => {
  console.log(`SnapSell server listening on port ${config.port}`)
})
chatHub.attach(server)
runGuestCleanup({ now: Date.now, storage, log }).then(() => runSampleSeed({ storage, now: Date.now, log }))
