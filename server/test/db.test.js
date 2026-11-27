import { describe, it, expect, afterAll } from 'vitest'
import mongoose from 'mongoose'
import { dbNameFromUri, assertTestDbName } from '../src/db.js'
import { startTestDb, stopTestDb } from './helpers/testDb.js'

describe('database names', () => {
  it('reads the name from a URI', () =>
    expect(dbNameFromUri('mongodb+srv://u:p@x.mongodb.net/snapsell_dev?retryWrites=true')).toBe('snapsell_dev'))
  it('lets tests use only a _test database', () => {
    expect(() => assertTestDbName('mongodb://127.0.0.1:1/snapsell_test')).not.toThrow()
    expect(() => assertTestDbName('mongodb://127.0.0.1:1/snapsell')).toThrow('ends in _test')
    expect(() => assertTestDbName('mongodb://127.0.0.1:1/snapsell_dev')).toThrow('ends in _test')
  })
})
describe('test database', () => {
  afterAll(stopTestDb)
  it('connects to snapsell_test', async () => {
    await startTestDb()
    expect(mongoose.connection.db.databaseName).toBe('snapsell_test')
  })
})
