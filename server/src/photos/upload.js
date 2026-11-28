import multer from 'multer'

export const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 2, fieldSize: 128, parts: 3 },
}).single('photo')

export function isJpeg(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
}

export function isFingerprint(s) {
  return typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)
}

export function isMode(value) {
  return value === 'one' || value === 'many'
}

export function hasOnlyPhotoFields(body) {
  return Object.keys(body ?? {}).every((key) => key === 'fingerprint' || key === 'mode')
}
