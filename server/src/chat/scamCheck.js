export const SCAM_CODES = ['pay_first', 'otp', 'upi_trick', 'off_app', 'link']

const RULES = {
  pay_first: {
    words: [
      /\badvance\b/,
      /\b(token|booking) amount\b/,
      /\btoken money\b/,
      /\b(pay|transfer) first\b/,
      /\bsend (the )?(money|payment) first\b/,
      /\bpay before\b/,
      /\b(pay|send|transfer)\b( \w+){0,3} (courier|delivery|shipping|transport) charges?\b/,
      /\b(courier|shipping|transport) charges? first\b/,
      /\bpehle (paise|payment|pay)\b/,
    ],
    raw: [],
  },
  otp: {
    words: [
      /\botp\b/,
      /\bone time password\b/,
      /\bverification code\b/,
      /\bthe code you( \w+)? (got|get|received|receive)\b/,
      /\b(tell|send|share|give|read)( me)? (the|that|this|your)( \d+)?( digit)? code\b/,
    ],
    raw: [],
  },
  upi_trick: {
    words: [
      /\bupi pin\b/,
      /\benter( your| the)? m?pin\b(?! code)/,
      /\bscan( (the|this|that|my|a))? qr\b/,
      /\bqr code\b/,
      /\bcollect request\b/,
      /\brequest money\b/,
      /\b(payment|money) request\b/,
    ],
    raw: [],
  },
  off_app: {
    words: [
      /\bwh?ats ?app?\b/,
      /\btelegram\b/,
      /\b(call|text) me on\b/,
    ],
    raw: [/(?<!\d)(?:(?:\+91|91|0)[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/],
  },
  link: {
    words: [],
    raw: [/https?:\/\/|\bwww\./],
  },
}

const HARMLESS = [
  /\b(thanks|thank you|thanku|thx) in advance\b/g,
  /\badvance (thanks|wishes|happy)\b/g,
  /\badvance mein (bata|batana|batao|inform|call)\b/g,
  /\bno advance (needed|required|cash)\b/g,
  /\badvance nahi (lunga|loonga|chahiye)\b/g,
  /\bpehle paise nahi\b/g,
  /\b(never|don t|dont|do not|not|won t|will not) (pay|send) (in advance|first|before)\b/g,
  /\b(don t|dont|do not|not|never) (take|need|want|accept|ask for)( any)? advance\b/g,
]

export function scamWarnings(text) {
  if (typeof text !== 'string') return []
  const lower = text.toLowerCase()
  let words = lower.replace(/[^\p{L}\p{N}]+/gu, ' ')
  for (const re of HARMLESS) words = words.replace(re, ' ')
  return SCAM_CODES.filter((code) => RULES[code].words.some((re) => re.test(words)) || RULES[code].raw.some((re) => re.test(lower)))
}
