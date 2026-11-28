export const CATEGORIES = [
  'Furniture',
  'Electronics',
  'Mobiles & Tablets',
  'Books & Stationery',
  'Clothing & Footwear',
  'Home & Kitchen',
  'Sports & Fitness',
  'Toys & Baby',
  'Cycles & Vehicle Parts',
  'Other',
]
export const CONDITIONS = ['New', 'Like new', 'Good', 'Fair', 'Needs repair']

export const FIELDS = ['title', 'description', 'category', 'condition', 'price']
export const TITLE_MAX = 80
export const DESCRIPTION_MAX = 1000
export const PRICE_MAX = 1000000
export const EMPTY_FIELDS = { title: '', description: '', category: '', condition: '', price: null }

function cleanText(value, max) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text.length >= 1 && text.length <= max ? text : null
}

function cleanChoice(value, list) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return list.includes(text) ? text : null
}

function cleanPrice(value) {
  return Number.isInteger(value) && value >= 0 && value <= PRICE_MAX ? value : null
}

const CLEANERS = {
  title: (value) => cleanText(value, TITLE_MAX),
  description: (value) => cleanText(value, DESCRIPTION_MAX),
  category: (value) => cleanChoice(value, CATEGORIES),
  condition: (value) => cleanChoice(value, CONDITIONS),
  price: cleanPrice,
}

const MESSAGES = {
  title: 'Please add a title (up to 80 characters).',
  description: 'Please add a description (up to 1000 characters).',
  category: 'Please pick a category.',
  condition: 'Please pick a condition.',
  price: 'Please enter a price in whole rupees (0 to 10,00,000).',
}

function cleanAll(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const fields = {}
  const badFields = []
  for (const name of FIELDS) {
    const cleaned = CLEANERS[name](source[name])
    if (cleaned === null) {
      fields[name] = EMPTY_FIELDS[name]
      badFields.push(name)
    } else {
      fields[name] = cleaned
    }
  }
  return { fields, badFields }
}

export function checkAiAnswer(raw) {
  const { fields, badFields } = cleanAll(raw)
  return { fields, blankFields: badFields }
}

export function validatePostedFields(body) {
  const { fields, badFields } = cleanAll(body)
  if (badFields.length === 0) return { ok: true, fields }
  const errors = {}
  for (const name of badFields) errors[name] = MESSAGES[name]
  return { ok: false, errors }
}

function sameValue(name, a, b) {
  if (name === 'price') return Number(a) === Number(b)
  return String(a).trim() === String(b).trim()
}

export function changedFields(aiFields, blankFields, postedFields) {
  return FIELDS.filter(
    (name) => !blankFields.includes(name) && !sameValue(name, aiFields[name], postedFields[name]),
  )
}

export function keepsAiWords({ blankFields, aiCategory, category }) {
  return !blankFields.includes('category') && category === aiCategory
}
