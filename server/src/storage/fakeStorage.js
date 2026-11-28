export function createFakeStorage() {
  const uploads = []
  const removed = []
  let nextNumber = 1
  let failNext = false

  async function upload(jpeg) {
    if (failNext) {
      failNext = false
      throw new Error('Fake upload failed')
    }
    uploads.push(jpeg)
    const publicId = `fake/${nextNumber}`
    nextNumber += 1
    return { publicId, version: 1, width: 1000, height: 750 }
  }

  async function remove(publicId) {
    removed.push(publicId)
  }

  function urls({ publicId, version }) {
    const base = 'https://fake.cloudinary.test'
    return {
      thumbUrl: `${base}/t_snapsell_thumb/v${version}/${publicId}`,
      fullUrl: `${base}/t_snapsell_full/v${version}/${publicId}`,
    }
  }

  function cleanUrls({ publicId, version }) {
    const base = 'https://fake.cloudinary.test/s--fake--/t_snapsell_nobg'
    return {
      thumbUrl: `${base}/t_snapsell_thumb_white/v${version}/${publicId}`,
      fullUrl: `${base}/t_snapsell_full_white/v${version}/${publicId}`,
    }
  }

  function cropUrls({ publicId, version }, { x, y, width, height }) {
    const base = `https://fake.cloudinary.test/s--fake--/c_crop,h_${height},w_${width},x_${x},y_${y}`
    return {
      thumbUrl: `${base}/t_snapsell_thumb/v${version}/${publicId}`,
      fullUrl: `${base}/t_snapsell_full/v${version}/${publicId}`,
    }
  }

  function failNextUpload() {
    failNext = true
  }

  return { uploads, removed, upload, remove, urls, cleanUrls, cropUrls, failNextUpload }
}
