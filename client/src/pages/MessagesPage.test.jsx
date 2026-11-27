import { it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import { ChatProvider } from '../chat/ChatContext.jsx'
import MessagesPage from './MessagesPage.jsx'
import { api } from '../api.js'
import { saveSession } from '../session.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const convo = (i, extra = {}) => ({ id: `c${i}`, listing: { id: `l${i}`, title: `Item ${i}` }, otherName: 'Ravi',
  lastMessageText: `Hello ${i}`, lastMessageAt: '2026-11-28T10:00:00.000Z', unread: 0, ...extra })
function show() {
  saveSession({ token: 'tok', user: { id: 'u1', name: 'Sam' } })
  const handlers = {}
  const socket = { on: (event, fn) => { (handlers[event] ??= []).push(fn) }, off() {}, disconnect() {} }
  render(<SessionProvider><ChatProvider connect={() => socket}><MemoryRouter><MessagesPage /></MemoryRouter></ChatProvider></SessionProvider>)
  return (event, data) => act(() => { for (const fn of handlers[event] ?? []) fn(data) })
}

it('lists conversations with the other person, the last message and new counts', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [convo(1, { unread: 2 }), convo(2)] } })
  show()
  expect(screen.getByRole('heading', { name: 'Messages' })).toBeTruthy()
  expect((await screen.findByRole('link', { name: /Item 1/ })).getAttribute('href')).toBe('/messages/c1')
  expect(screen.getAllByText('with Ravi')).toHaveLength(2); expect(screen.getByText('Hello 1')).toBeTruthy()
  expect(screen.getByText('2 new')).toBeTruthy(); expect(screen.queryByText('0 new')).toBeNull()
  expect(api.get).toHaveBeenCalledWith('/api/conversations')
  expect(screen.getByRole('link', { name: 'Item 1 · with Ravi · Hello 1 · 2 new' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Item 2 · with Ravi · Hello 2' })).toBeTruthy()
})
it('says when there are no messages', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [] } })
  show()
  expect(await screen.findByText('No messages yet.')).toBeTruthy()
})
it('reloads the list when a new message arrives', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [convo(1)] } })
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [convo(2), convo(1)] } })
  const fire = show(); await screen.findByText('Hello 1')
  fire('message:new', { conversationId: 'c2', message: { id: 'm9' } })
  expect(await screen.findByText('Hello 2')).toBeTruthy(); expect(api.get).toHaveBeenCalledTimes(2)
})
it('keeps the newest list when an older reload finishes last', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [convo(1)] } })
  let finishOld; api.get.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve }))
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { conversations: [convo(3), convo(1)] } })
  const fire = show(); await screen.findByText('Hello 1')
  fire('message:new', { conversationId: 'c2', message: { id: 'm1' } })
  fire('message:new', { conversationId: 'c3', message: { id: 'm2' } })
  expect(await screen.findByText('Hello 3')).toBeTruthy()
  finishOld({ ok: true, status: 200, data: { conversations: [convo(2), convo(1)] } })
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByText('Hello 2')).toBeNull(); expect(screen.getByText('Hello 3')).toBeTruthy()
})
