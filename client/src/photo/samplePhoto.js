export const SAMPLE_PHOTOS = { one: '/samples/canon-camera.jpg', many: '/samples/shelf-plants-shakers.jpg' }

export class SamplePhotoError extends Error {
  constructor() {
    super("The sample photo couldn't be loaded.")
    this.name = 'SamplePhotoError'
  }
}

export async function loadSamplePhoto(mode) {
  const path = SAMPLE_PHOTOS[mode]
  let res
  try {
    res = await fetch(path)
  } catch {
    throw new SamplePhotoError()
  }
  const type = res.headers?.get('content-type') ?? ''
  if (!res.ok || !type.startsWith('image/')) throw new SamplePhotoError()
  const blob = await res.blob()
  return new File([blob], path.split('/').pop(), { type: blob.type || 'image/jpeg' })
}
