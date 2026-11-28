export const SCAM_CODES = ['pay_first', 'otp', 'upi_trick', 'off_app', 'link']

const WORD_RULES = {
  pay_first: [
    /\badvance\b/,
    /\b(token|booking) amount\b/,
    /\b(pay|transfer) first\b/,
    /\bsend (the )?(money|payment) first\b/,
    /\bpay before\b/,
    /\b(pay|send)\b.*\b(courier|delivery) charges?\b/,
    /\b(courier|delivery) charges?\b.*\b(pay|send)\b/,
    /\bpehle (paise|payment)\b/,
  ],
  otp: [
    /\botp\b/,
    /\bone time password\b/,
    /\bverification code\b/,
    /\bthe code you (got|get|received|receive)\b/,
  ],
  upi_trick: [
    /\bupi pin\b/,
    /\benter your pin\b/,
    /\bscan (the|this|that|my|a) qr\b/,
    /\bqr code\b/,
    /\bcollect request\b/,
    /\brequest money\b/,
  ],
  off_app: [
    /\bwhatsapp\b/,
    /\btelegram\b/,
    /\b(call|text) me on\b/,
  ],
}

const PHONE = /(?<!\d)(?:(?:\+91|91|0)[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/
const LINK = /https?:\/\/|www\./

export function scamWarnings(text) {
  if (typeof text !== 'string') return []
  const lower = text.toLowerCase()
  const words = lower.replace(/[^\p{L}\p{N}]+/gu, ' ')
  const hit = (code) => WORD_RULES[code].some((re) => re.test(words))
  return SCAM_CODES.filter((code) => {
    if (code === 'off_app') return hit(code) || PHONE.test(lower)
    if (code === 'link') return LINK.test(lower)
    return hit(code)
  })
}
