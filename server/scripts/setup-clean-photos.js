import { v2 as cloudinary } from 'cloudinary'

const names = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
const missing = names.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(`Missing in server/.env: ${missing.join(', ')}`)
  process.exit(1)
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
  hide_sensitive: true,
})

const transformations = {
  snapsell_nobg: 'e_background_removal',
  snapsell_thumb_white: 'b_white,c_pad,w_400,h_400,q_auto,f_jpg',
  snapsell_full_white: 'b_white,c_limit,w_1024,h_1024,q_auto,f_jpg',
}

function messageOf(error) {
  let message = String(error?.error?.message ?? error?.message ?? 'unknown error')
  for (const secret of [process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET]) {
    message = message.split(secret).join('***')
  }
  return message
}

for (const [name, definition] of Object.entries(transformations)) {
  let action = 'created'
  try {
    try {
      await cloudinary.api.create_transformation(name, definition)
    } catch (error) {
      const exists = error?.error?.http_code === 409 || /exist/i.test(String(error?.error?.message ?? error?.message ?? ''))
      if (!exists) throw error
      await cloudinary.api.update_transformation(name, { unsafe_update: definition })
      action = 'updated'
    }
    await cloudinary.api.update_transformation(name, { allowed_for_strict: false })
  } catch (error) {
    console.error(`${name}: failed (${messageOf(error)})`)
    process.exit(1)
  }
  console.log(`${name}: ${action}, allowed for strict = false`)
}
