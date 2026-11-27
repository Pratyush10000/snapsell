import { it, expect, afterEach } from 'vitest'
import { createServer } from 'node:http'
import { io as connect } from 'socket.io-client'
import { createChatHub } from '../src/chat/chatHub.js'
import { signToken } from '../src/auth/tokens.js'

const SECRET = 'test-secret'
let hub = null; const clients = []
async function startHub() {
  hub = createChatHub({ jwtSecret: SECRET, clientOrigin: 'http://localhost:5173' })
  const server = createServer(); hub.attach(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${server.address().port}`
}
function client(url, token) {
  const socket = connect(url, { transports: ['websocket'], auth: token ? { token } : {}, reconnection: false, forceNew: true })
  clients.push(socket); return socket
}
const connected = (socket) => new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject) })
const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve))
afterEach(async () => { for (const socket of clients.splice(0)) socket.disconnect(); if (hub) await hub.close(); hub = null })

it('refuses a connection without a token or with a bad one', async () => {
  const url = await startHub()
  await expect(connected(client(url))).rejects.toThrow('unauthorized')
  await expect(connected(client(url, 'not-a-token'))).rejects.toThrow('unauthorized')
  await expect(connected(client(url, signToken('user-a', 'other-secret')))).rejects.toThrow('unauthorized')
})
it('sends to every connection of one user and nobody else', async () => {
  const url = await startHub()
  const a1 = client(url, signToken('user-a', SECRET)); const a2 = client(url, signToken('user-a', SECRET)); const b = client(url, signToken('user-b', SECRET))
  await Promise.all([a1, a2, b].map(connected))
  let bHeard = false; b.on('unread', () => { bHeard = true })
  const heard = Promise.all([next(a1, 'unread'), next(a2, 'unread')])
  hub.sendToUser('user-a', 'unread', { count: 2 })
  expect(await heard).toEqual([{ count: 2 }, { count: 2 }])
  await new Promise((resolve) => setTimeout(resolve, 50)); expect(bHeard).toBe(false)
})
it('does nothing when asked to send before it is attached', () => {
  const lone = createChatHub({ jwtSecret: SECRET, clientOrigin: 'http://localhost:5173' })
  expect(() => lone.sendToUser('user-a', 'unread', { count: 1 })).not.toThrow()
})
it('drops a connection that sends more than 20 KB', async () => {
  const url = await startHub()
  const a = client(url, signToken('user-a', SECRET)); await connected(a)
  const gone = next(a, 'disconnect')
  a.emit('anything', 'x'.repeat(30 * 1024))
  expect(await gone).toBeTruthy()
})
