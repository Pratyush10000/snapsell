import { it, expect, vi } from 'vitest'
import { createCloudinaryStorage } from '../src/storage/cloudinaryStorage.js'
import { createFakeStorage } from '../src/storage/fakeStorage.js'

const uploader = { upload: vi.fn(async () => ({ public_id: 'snapsell-dev/x', version: 5, width: 1024, height: 768 })), destroy: vi.fn(async () => ({})) }
const storage = createCloudinaryStorage({ cloudName: 'demo', apiKey: 'k', apiSecret: 's', folder: 'snapsell-dev', uploader })

it('builds addresses from the two named sizes', () => {
  expect(storage.urls({ publicId: 'snapsell/abc', version: 17 })).toEqual({
    thumbUrl: 'https://res.cloudinary.com/demo/image/upload/t_snapsell_thumb/v17/snapsell/abc',
    fullUrl: 'https://res.cloudinary.com/demo/image/upload/t_snapsell_full/v17/snapsell/abc' })
})
it('uploads into the folder and returns the public ID and version', async () => {
  expect(await storage.upload(Buffer.from([0xff, 0xd8, 0xff]))).toEqual({ publicId: 'snapsell-dev/x', version: 5, width: 1024, height: 768 })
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
  expect(await fake.upload(Buffer.from('a'))).toEqual({ publicId: 'fake/1', version: 1, width: 1000, height: 750 })
})
it('the fake records uploads and removals and builds fake addresses', async () => {
  const fake = createFakeStorage()
  const photo = Buffer.from('a')
  await fake.upload(photo)
  expect(await fake.upload(Buffer.from('b'))).toEqual({ publicId: 'fake/2', version: 1, width: 1000, height: 750 })
  await fake.remove('fake/1')
  expect(fake.uploads).toHaveLength(2)
  expect(fake.uploads[0]).toBe(photo)
  expect(fake.removed).toEqual(['fake/1'])
  expect(fake.urls({ publicId: 'fake/1', version: 1 })).toEqual({
    thumbUrl: 'https://fake.cloudinary.test/t_snapsell_thumb/v1/fake/1',
    fullUrl: 'https://fake.cloudinary.test/t_snapsell_full/v1/fake/1' })
})
it('builds signed cleaned addresses that chain removal, then the white size', () => {
  const p = { publicId: 'snapsell/abc', version: 17 }
  const a = createCloudinaryStorage({ cloudName: 'demo', apiKey: 'k', apiSecret: 's1', folder: 'f', uploader })
  const b = createCloudinaryStorage({ cloudName: 'demo', apiKey: 'k', apiSecret: 's2', folder: 'f', uploader })
  const { thumbUrl, fullUrl } = a.cleanUrls(p)
  expect(thumbUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/s--[A-Za-z0-9_-]{8}--\/t_snapsell_nobg\/t_snapsell_thumb_white\/v17\/snapsell\/abc$/)
  expect(fullUrl).toMatch(/\/s--[A-Za-z0-9_-]{8}--\/t_snapsell_nobg\/t_snapsell_full_white\/v17\/snapsell\/abc$/)
  expect(b.cleanUrls(p).thumbUrl).not.toBe(thumbUrl)
})
it('the fake builds recognisable cleaned addresses', () => {
  expect(createFakeStorage().cleanUrls({ publicId: 'fake/1', version: 1 })).toEqual({
    thumbUrl: 'https://fake.cloudinary.test/s--fake--/t_snapsell_nobg/t_snapsell_thumb_white/v1/fake/1',
    fullUrl: 'https://fake.cloudinary.test/s--fake--/t_snapsell_nobg/t_snapsell_full_white/v1/fake/1' })
})
it('builds signed close-up addresses that crop first, then use the named size', () => {
  const p = { publicId: 'snapsell/abc', version: 17, width: 1000, height: 750 }
  const crop = { x: 160, y: 45, width: 480, height: 360 }
  const a = createCloudinaryStorage({ cloudName: 'demo', apiKey: 'k', apiSecret: 's1', folder: 'f', uploader })
  const b = createCloudinaryStorage({ cloudName: 'demo', apiKey: 'k', apiSecret: 's2', folder: 'f', uploader })
  const { thumbUrl, fullUrl } = a.cropUrls(p, crop)
  expect(thumbUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/s--[A-Za-z0-9_-]{8}--\/c_crop,h_360,w_480,x_160,y_45\/t_snapsell_thumb\/v17\/snapsell\/abc$/)
  expect(fullUrl).toMatch(/\/s--[A-Za-z0-9_-]{8}--\/c_crop,h_360,w_480,x_160,y_45\/t_snapsell_full\/v17\/snapsell\/abc$/)
  expect(b.cropUrls(p, crop).thumbUrl).not.toBe(thumbUrl)
})
it('the fake builds recognisable close-up addresses', () => {
  expect(createFakeStorage().cropUrls({ publicId: 'fake/1', version: 1 }, { x: 160, y: 45, width: 480, height: 360 })).toEqual({
    thumbUrl: 'https://fake.cloudinary.test/s--fake--/c_crop,h_360,w_480,x_160,y_45/t_snapsell_thumb/v1/fake/1',
    fullUrl: 'https://fake.cloudinary.test/s--fake--/c_crop,h_360,w_480,x_160,y_45/t_snapsell_full/v1/fake/1' })
})
