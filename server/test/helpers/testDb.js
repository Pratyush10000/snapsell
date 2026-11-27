import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { assertTestDbName, connectDb } from '../../src/db.js'

let memoryServer

export async function startTestDb() {
  memoryServer = await MongoMemoryServer.create()
  const uri = memoryServer.getUri('snapsell_test')
  assertTestDbName(uri)
  await connectDb(uri)
  await mongoose.syncIndexes()
}

export async function clearTestDb() {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({})
  }
}

export async function stopTestDb() {
  await mongoose.disconnect()
  if (memoryServer) await memoryServer.stop()
}
