import { it, expect, vi } from 'vitest'
import { createCloudinaryStorage } from '../src/storage/cloudinaryStorage.js'
import { createFakeStorage } from '../src/storage/fakeStorage.js'

const uploader = { upload: vi.fn(async () => ({ public_id: 'snapsell-dev/x', version: 5 })), destroy: vi.fn(async () => ({})) }
const storage = createCloudinaryStorage({ cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'snapsell-dev', uploader })

it('builds addresses from the two named sizes', () => {
  expect(storage.urls({ publicId: 'snapsell/abc', version: 17 })).toEqual({
    thumbUrl: 'https://res.cloudinary.com/demo/image/upload/t_snapsell_thumb/v17/snapsell/abc',
    fullUrl: 'https://res.cloudinary.com/demo/image/upload/t_snapsell_full/v17/snapsell/abc' })
})
it('uploads into the folder and returns the public ID and version', async () => {
  expect(await storage.upload(Buffer.from([0xff, 0xd8, 0xff]))).toEqual({ publicId: 'snapsell-dev/x', version: 5 })
  const [data, options] = uploader.upload.mock.calls[0]
  expect(data.startsWith('data:image/jpeg;base64,')).toBe(true)
  expect(options).toMatchObject({ folder: 'snapsell-dev', resource_type: 'image' })
})
it('removes by public ID', async () => {
  await storage.remove('snapsell-dev/x')
  expect(uploader.destroy).toHaveBeenCalledWith('snapsell-dev/x', { invalidate: true })
})
it('the fake can fail one upload', async () => {
  const fake = createFakeStorage(); fake.failNextUpload()
  await expect(fake.upload(Buffer.from('a'))).rejects.toThrow()
  expect(await fake.upload(Buffer.from('a'))).toEqual({ publicId: 'fake/1', version: 1 })
})
it('the fake records uploads and removals and builds fake addresses', async () => {
  const fake = createFakeStorage()
  const photo = Buffer.from('a')
  await fake.upload(photo)
  expect(await fake.upload(Buffer.from('b'))).toEqual({ publicId: 'fake/2', version: 1 })
  await fake.remove('fake/1')
  expect(fake.uploads).toHaveLength(2)
  expect(fake.uploads[0]).toBe(photo)
  expect(fake.removed).toEqual(['fake/1'])
  expect(fake.urls({ publicId: 'fake/1', version: 1 })).toEqual({
    thumbUrl: 'https://fake.cloudinary.test/t_snapsell_thumb/v1/fake/1',
    fullUrl: 'https://fake.cloudinary.test/t_snapsell_full/v1/fake/1' })
})
