import { v2 as cloudinary } from 'cloudinary'

export function createCloudinaryStorage({ cloudName, apiKey, apiSecret, folder, uploader }) {
  if (!uploader) {
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true })
    uploader = cloudinary.uploader
  }

  async function upload(jpeg) {
    const data = `data:image/jpeg;base64,${jpeg.toString('base64')}`
    const result = await uploader.upload(data, { folder, resource_type: 'image' })
    return { publicId: result.public_id, version: result.version }
  }

  async function remove(publicId) {
    await uploader.destroy(publicId, { invalidate: true })
  }

  function urls({ publicId, version }) {
    const base = `https://res.cloudinary.com/${cloudName}/image/upload`
    return {
      thumbUrl: `${base}/t_snapsell_thumb/v${version}/${publicId}`,
      fullUrl: `${base}/t_snapsell_full/v${version}/${publicId}`,
    }
  }

  return { upload, remove, urls }
}
