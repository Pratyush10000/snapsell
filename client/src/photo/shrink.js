export class UnreadablePhotoError extends Error {
  constructor() {
    super('The browser could not open this photo.')
    this.name = 'UnreadablePhotoError'
  }
}

export function fitWithin(width, height, maxSide = 1024) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export async function shrinkToJpeg(file, { maxSide = 1024, quality = 0.85 } = {}) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new UnreadablePhotoError()
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new UnreadablePhotoError())), 'image/jpeg', quality)
    })
  } finally {
    bitmap.close()
  }
}
