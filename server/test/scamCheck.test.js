import { it, expect } from 'vitest'
import { scamWarnings, SCAM_CODES } from '../src/chat/scamCheck.js'

const CASES = {
  pay_first: ['Please pay 500 advance to book it', 'Send the token amount of 1000 first', 'Pay first, then I will send it',
    'I am in the army, pay the courier charges and I will ship it', 'pehle paise bhejo', 'advance bhejo bhai', 'Transfer first, then pickup',
    'No advance, no deal', 'Dont worry, just pay advance', 'Thanks in advance, send the token amount', 'No advance needed, just pay the courier charges',
    'pehle pay karo phir bhejunga', 'Send token money', 'Pay shipping charges first', 'Pay the transport charges'],
  otp: ['Tell me the OTP you got', 'Share the one time password', 'Send me the verification code', 'What is the code you received?',
    'What is the code you have received?', 'Send me the code you just got', 'Tell me the code', 'Share the 6 digit code sent to your phone'],
  upi_trick: ['Enter your UPI PIN to receive the money', 'Scan this QR to get paid', 'I sent a collect request, accept it', 'I will send a QR code',
    'Scan QR to receive money', 'Scan QR and enter PIN to get the money', 'Enter PIN to receive the payment', 'Enter the PIN and you will get 5000', 'Enter your mpin',
    'I have sent a payment request, accept it to receive money'],
  off_app: ['WhatsApp me', 'Message me on Telegram', 'Call me on 9876543210', 'My number is +91 98765 43210', 'Text me on 098765-43210',
    'Whats app me', 'Watsapp me', 'whatsap me'],
  link: ['Check http://bit.ly/abc', 'See https://example.com/item', 'Go to www.example.com'],
}

it('finds each kind of scam message', () => {
  for (const [code, texts] of Object.entries(CASES)) for (const text of texts) expect(scamWarnings(text), text).toContain(code)
})
it('leaves normal messages alone', () => {
  for (const text of ["I'll pay when we meet", 'I will pay cash on pickup', 'Is it still available?', 'Can you do 1500?',
    'Meet at the metro station at 5', 'Price is 2000', 'Final price 15000', 'Pin code 560001', 'Order number 123456789012',
    'Is this the advanced model?', 'Thanks, see you tomorrow',
    'Thanks in advance', 'Thank you in advance for the quick reply', 'Advance happy Diwali', 'Aane se pehle advance mein bata dena',
    'No advance needed, pay cash when you pick it up', 'No advance. Cash on pickup only.', 'I do not take any advance',
    'Bhai advance nahi lunga, cash on pickup', 'Main pehle paise nahi dunga, pehle dekhunga', 'I will not pay first, I want to see it',
    'Send me pics. What are the delivery charges?', 'Awww. Thanks!', 'What app do you use?', 'Whatsup bro',
    'Enter the pin code 560001 in the form', 'Send me the pin code of your area']) {
    expect(scamWarnings(text), text).toEqual([])
  }
})
it('lists each warning once, in a fixed order', () => {
  expect(SCAM_CODES).toEqual(['pay_first', 'otp', 'upi_trick', 'off_app', 'link'])
  expect(scamWarnings('WhatsApp me at 9876543210, pay advance, share the OTP, see https://x.co, WHATSAPP again'))
    .toEqual(['pay_first', 'otp', 'off_app', 'link'])
  expect(scamWarnings('Never pay in advance or share an OTP')).toEqual(['otp'])
  expect(scamWarnings(null)).toEqual([]); expect(scamWarnings(42)).toEqual([])
  expect(scamWarnings('')).toEqual([]); expect(scamWarnings(undefined)).toEqual([])
})
