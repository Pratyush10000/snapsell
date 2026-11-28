import { v2 as cloudinary } from 'cloudinary'

export function createCloudinaryStorage({ cloudName, apiKey, apiSecret, folder, uploader }) {
  if (!uploader) {
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true, hide_sensitive: true })
    uploader = cloudinary.uploader
  }

  async function upload(jpeg) {
    const data = `data:image/jpeg;base64,${jpeg.toString('base64')}`
    const result = await uploader.upload(data, { folder, resource_type: 'image' })
    return { publicId: result.public_id, version: result.version, width: result.width, height: result.height }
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

  function cleanUrls({ publicId, version }) {
    function signed(sizeName) {
      return cloudinary.url(publicId, {
        cloud_name: cloudName,
        api_secret: apiSecret,
        secure: true,
        sign_url: true,
        version,
        analytics: false,
        transformation: [{ transformation: 'snapsell_nobg' }, { transformation: sizeName }],
      })
    }
    return { thumbUrl: signed('snapsell_thumb_white'), fullUrl: signed('snapsell_full_white') }
  }

  function cropUrls({ publicId, version }, { x, y, width, height }) {
    function signed(sizeName) {
      return cloudinary.url(publicId, {
        cloud_name: cloudName,
        api_secret: apiSecret,
        secure: true,
        sign_url: true,
        version,
        analytics: false,
        transformation: [{ crop: 'crop', x, y, width, height }, { transformation: sizeName }],
      })
    }
    return { thumbUrl: signed('snapsell_thumb'), fullUrl: signed('snapsell_full') }
  }

  return { upload, remove, urls, cleanUrls, cropUrls }
}
