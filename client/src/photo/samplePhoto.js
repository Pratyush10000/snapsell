export const SAMPLE_PHOTOS = { one: '/samples/canon-camera.jpg', many: '/samples/shelf-plants-shakers.jpg' }

export async function loadSamplePhoto(mode) {
  const path = SAMPLE_PHOTOS[mode]
  const res = await fetch(path)
  if (!res.ok) throw new Error('The sample photo could not be loaded.')
  const blob = await res.blob()
  return new File([blob], path.split('/').pop(), { type: 'image/jpeg' })
}
