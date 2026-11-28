import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import { ChatProvider } from '../chat/ChatContext.jsx'
import ConversationPage from './ConversationPage.jsx'
import { api } from '../api.js'
import { saveSession } from '../session.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const HEADER = { id: 'c1', listing: { id: 'l1', title: 'Wooden study table', available: true }, otherName: 'Ravi', role: 'seller' }
const msg = (i, mine = false) => ({ id: `m${i}`, text: `Text ${i}`, mine, createdAt: '2026-11-28T10:00:00.000Z' })
const ok = (data) => ({ ok: true, status: 200, data })
function show({ header = ok(HEADER), pages = [ok({ messages: [msg(1), msg(2, true)], hasMore: false })], sendReply } = {}) {
  saveSession({ token: 'tok', user: { id: 'u1', name: 'Sam' } })
  const queue = [...pages]
  api.get.mockImplementation(async (url) => {
    if (url === '/api/conversations/c1') return header
    if (url.startsWith('/api/conversations/c1/messages')) return queue.length > 1 ? queue.shift() : queue[0]
    return ok({ count: 0 })
  })
  api.post.mockImplementation(async (url) => (url.endsWith('/read') ? ok({ count: 0 }) : sendReply ?? { ok: false, status: 0, data: null }))
  const handlers = {}
  const socket = { on: (event, fn) => { (handlers[event] ??= []).push(fn) }, off() {}, disconnect() {} }
  render(<SessionProvider><ChatProvider connect={() => socket}><MemoryRouter initialEntries={['/messages/c1']}><Routes>
    <Route path="/messages/:id" element={<ConversationPage />} />
  </Routes></MemoryRouter></ChatProvider></SessionProvider>)
  return (event, data) => act(() => { for (const fn of handlers[event] ?? []) fn(data) })
}
const readCalls = () => api.post.mock.calls.filter(([url]) => url === '/api/conversations/c1/read').length

it('shows the conversation and marks it read', async () => {
  show()
  expect((await screen.findByRole('link', { name: 'Wooden study table' })).getAttribute('href')).toBe('/listings/l1')
  expect(screen.getByText('Chat with Ravi')).toBeTruthy()
  expect((await screen.findByText('Text 1')).closest('li').textContent).toContain('Ravi')
  expect(screen.getByText('Text 2').closest('li').textContent).toContain('You')
  await waitFor(() => expect(readCalls()).toBe(1)); expect(api.post).toHaveBeenCalledWith('/api/conversations/c1/read', {})
  expect(screen.getByText('Text 1').closest('li').textContent).toMatch(/^Ravi: Text 1 · /)
  expect(screen.getByText('Text 1').className).toContain('chat-text')
})
it('sends a message and shows it once even when its live copy arrives too', async () => {
  const fire = show({ sendReply: { ok: true, status: 201, data: { message: msg(3, true) } } }); await screen.findByText('Text 1')
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Text 3' } })
  fire('message:new', { conversationId: 'c1', message: msg(3, true) })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(screen.getByLabelText('Message').value).toBe(''))
  expect(screen.getAllByText('Text 3')).toHaveLength(1)
  expect(api.post).toHaveBeenCalledWith('/api/conversations/c1/messages', { text: 'Text 3' })
})
it('keeps the text and says so when sending fails', async () => {
  show(); await screen.findByText('Text 1')
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Text 3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText("Couldn't send. Please try again.")).toBeTruthy(); expect(screen.getByLabelText('Message').value).toBe('Text 3')
})
it('disables Send for blank text and caps the length', async () => {
  show(); await screen.findByText('Text 1')
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: '   ' } })
  expect(screen.getByRole('button', { name: 'Send' }).disabled).toBe(true); expect(screen.getByLabelText('Message').maxLength).toBe(1000)
})
it('adds a live message from the other person and marks it read, but ignores other conversations', async () => {
  const fire = show(); await screen.findByText('Text 1'); await waitFor(() => expect(readCalls()).toBe(1))
  fire('message:new', { conversationId: 'c2', message: msg(9) })
  fire('message:new', { conversationId: 'c1', message: msg(4) })
  expect(await screen.findByText('Text 4')).toBeTruthy(); expect(screen.queryByText('Text 9')).toBeNull()
  await waitFor(() => expect(readCalls()).toBe(2))
})
it('loads older messages', async () => {
  show({ pages: [ok({ messages: [msg(31), msg(32)], hasMore: true }), ok({ messages: [msg(30)], hasMore: false })] })
  fireEvent.click(await screen.findByRole('button', { name: 'Load older messages' }))
  expect(await screen.findByText('Text 30')).toBeTruthy()
  expect(api.get).toHaveBeenCalledWith('/api/conversations/c1/messages?before=m31')
  const texts = screen.getAllByText(/^Text \d+$/).map((node) => node.textContent)
  expect(texts).toEqual(['Text 30', 'Text 31', 'Text 32']); expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull()
})
it('reloads messages after a reconnect', async () => {
  const fire = show({ pages: [ok({ messages: [msg(1)], hasMore: false }), ok({ messages: [msg(1), msg(5)], hasMore: false })] })
  await screen.findByText('Text 1')
  fire('connect'); fire('connect')
  expect(await screen.findByText('Text 5')).toBeTruthy()
})
it('says when the conversation is not found', async () => {
  show({ header: { ok: false, status: 404, data: { error: 'Conversation not found.' } } })
  expect(await screen.findByText('Conversation not found.')).toBeTruthy()
})
it('says when the listing is gone', async () => {
  show({ header: ok({ ...HEADER, listing: { ...HEADER.listing, available: false } }) })
  expect(await screen.findByText('This listing is no longer available.')).toBeTruthy()
})
it('keeps Send working when a reconnect happens while sending', async () => {
  const fire = show(); await screen.findByText('Text 1')
  let finishSend
  api.post.mockImplementation(async (url) => (url.endsWith('/read') ? ok({ count: 0 }) : new Promise((resolve) => { finishSend = resolve })))
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Text 3' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  fire('connect'); fire('connect')
  await act(async () => { finishSend({ ok: true, status: 201, data: { message: msg(3, true) } }) })
  await waitFor(() => expect(screen.getByLabelText('Message').value).toBe(''))
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Next' } })
  expect(screen.getByRole('button', { name: 'Send' }).disabled).toBe(false)
})
it('keeps Load older working when a reconnect happens while loading older messages', async () => {
  const first = ok({ messages: [msg(31), msg(32)], hasMore: true })
  const fire = show({ pages: [first] }); await screen.findByText('Text 31')
  let finishOlder
  api.get.mockImplementation(async (url) => {
    if (url === '/api/conversations/c1') return ok(HEADER)
    if (url.includes('?before=')) return new Promise((resolve) => { finishOlder = resolve })
    if (url.startsWith('/api/conversations/c1/messages')) return first
    return ok({ count: 0 })
  })
  fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }))
  fire('connect'); fire('connect')
  await act(async () => { finishOlder(ok({ messages: [msg(30)], hasMore: false })) })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Load older messages' }).disabled).toBe(false))
  expect(screen.queryByText('Text 30')).toBeNull()
})
it('keeps a live message that arrives while the page is reloading', async () => {
  const fire = show({ pages: [ok({ messages: [msg(1)], hasMore: false })] }); await screen.findByText('Text 1')
  let finishReload
  api.get.mockImplementation(async (url) => {
    if (url === '/api/conversations/c1') return ok(HEADER)
    if (url.startsWith('/api/conversations/c1/messages')) return new Promise((resolve) => { finishReload = resolve })
    return ok({ count: 0 })
  })
  fire('connect'); fire('connect')
  fire('message:new', { conversationId: 'c1', message: msg(9) })
  expect(await screen.findByText('Text 9')).toBeTruthy()
  await act(async () => { finishReload(ok({ messages: [msg(1)], hasMore: false })) })
  expect(screen.getByText('Text 9')).toBeTruthy(); expect(screen.getAllByText('Text 1')).toHaveLength(1)
})

const PAY = 'Be careful: this asks you to pay before you see the item. Pay only when you meet and check it.'
const LINK = "Be careful: this message has a link. Don't open it or enter any details on it."
const OTP = 'Be careful: never share an OTP or any code you receive, not even with a buyer or seller.'

it('shows the safety tip', async () => {
  show()
  expect(await screen.findByText('Stay safe: meet in a public place, check the item, then pay. Never pay in advance or share an OTP.')).toBeTruthy()
})
it('shows warnings under a received message, not under my own or a clean one', async () => {
  show({ pages: [ok({ messages: [{ ...msg(1), warnings: ['pay_first', 'link', 'unknown'] }, { ...msg(2, true), warnings: ['pay_first'] }, msg(3)], hasMore: false })] })
  const first = (await screen.findByText('Text 1')).closest('li')
  expect(first.querySelectorAll('.scam-warning')).toHaveLength(2)
  expect(within(first).getByText(PAY).className).toBe('scam-warning'); expect(within(first).getByText(LINK)).toBeTruthy()
  expect(screen.getAllByText(PAY)).toHaveLength(1)
  expect(screen.getByText('Text 3').closest('li').querySelector('.scam-warning')).toBeNull()
})
it('shows warnings on a live message', async () => {
  const fire = show(); await screen.findByText('Text 1')
  fire('message:new', { conversationId: 'c1', message: { ...msg(4), warnings: ['otp'] } })
  expect(await screen.findByText(OTP)).toBeTruthy()
})
