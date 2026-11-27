import mongoose from 'mongoose'

export function dbNameFromUri(uri) {
  const afterHost = uri.replace(/^mongodb(\+srv)?:\/\/[^/]*/, '')
  return afterHost.split('?')[0].replace(/^\//, '')
}

export function assertTestDbName(uri) {
  if (!dbNameFromUri(uri).endsWith('_test')) {
    throw new Error('Tests must use a database whose name ends in _test')
  }
}

export async function connectDb(uri) {
  if (!dbNameFromUri(uri)) throw new Error('MONGODB_URI must include a database name')
  await mongoose.connect(uri)
}
