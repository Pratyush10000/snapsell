const MARGIN = 0.1
const MIN_SIDE = 48

export function closeUpCrop(box, photo) {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return null
  if (!(photo?.width > 0) || !(photo?.height > 0)) return null
  const [ymin, xmin, ymax, xmax] = box
  const top = (ymin / 1000) * photo.height
  const bottom = (ymax / 1000) * photo.height
  const left = (xmin / 1000) * photo.width
  const right = (xmax / 1000) * photo.width
  const marginX = (right - left) * MARGIN
  const marginY = (bottom - top) * MARGIN
  const x = Math.round(Math.max(0, left - marginX))
  const y = Math.round(Math.max(0, top - marginY))
  const width = Math.round(Math.min(photo.width, right + marginX)) - x
  const height = Math.round(Math.min(photo.height, bottom + marginY)) - y
  if (Math.min(width, height) < MIN_SIDE) return null
  return { x, y, width, height }
}
