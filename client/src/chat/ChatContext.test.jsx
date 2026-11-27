import { it, expect, vi } from 'vitest'
import { useEffect } from 'react'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import { SessionProvider, useSession } from '../SessionContext.jsx'
import { ChatProvider, useChat } from './ChatContext.jsx'
import { api } from '../api.js'
import { saveSession } from '../session.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
function fakeSocket() {
  const handlers = {}
  return { on: vi.fn((event, fn) => { (handlers[event] ??= []).push(fn) }), off: vi.fn(), disconnect: vi.fn(),
    fire: (event, data) => act(() => { for (const fn of handlers[event] ?? []) fn(data) }) }
}
function Probe({ events }) {
  const { unreadCount, subscribe } = useChat(); const { signOut } = useSession()
  useEffect(() => subscribe((event) => events.push(event)), [subscribe])
  return <><p>count {unreadCount}</p><button onClick={signOut}>Log out</button></>
}
const setUp = ({ loggedIn = true } = {}) => {
  if (loggedIn) saveSession({ token: 'tok', user: { id: 'u1', name: 'Asha' } })
  const socket = fakeSocket(); const connect = vi.fn(() => socket); const events = []
  render(<SessionProvider><ChatProvider connect={connect}><Probe events={events} /></ChatProvider></SessionProvider>)
  return { socket, connect, events }
}

it('does not connect when logged out', () => {
  const { connect } = setUp({ loggedIn: false })
  expect(connect).not.toHaveBeenCalled(); expect(screen.getByText('count 0')).toBeTruthy()
})
it('connects with the token and loads the unread count', async () => {
  api.get.mockResolvedValue({ ok: true, status: 200, data: { count: 2 } })
  const { socket, connect } = setUp()
  expect(connect).toHaveBeenCalledWith('tok')
  socket.fire('connect')
  expect(await screen.findByText('count 2')).toBeTruthy(); expect(api.get).toHaveBeenCalledWith('/api/conversations/unread')
})
it('follows live news and passes messages to pages', async () => {
  const { socket, events } = setUp()
  socket.fire('unread', { count: 5 })
  expect(await screen.findByText('count 5')).toBeTruthy()
  socket.fire('message:new', { conversationId: 'c1', message: { id: 'm1' } })
  expect(events).toEqual([{ type: 'message', conversationId: 'c1', message: { id: 'm1' } }])
})
it('reloads the count and tells pages after a reconnect', async () => {
  api.get.mockResolvedValue({ ok: true, status: 200, data: { count: 1 } })
  const { socket, events } = setUp()
  socket.fire('connect'); await screen.findByText('count 1')
  expect(events).toEqual([])
  api.get.mockResolvedValue({ ok: true, status: 200, data: { count: 4 } })
  socket.fire('connect')
  expect(await screen.findByText('count 4')).toBeTruthy(); expect(events).toEqual([{ type: 'reconnect' }]); expect(api.get).toHaveBeenCalledTimes(2)
})
it('disconnects on log out', async () => {
  const { socket } = setUp()
  socket.fire('unread', { count: 3 }); await screen.findByText('count 3')
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(socket.disconnect).toHaveBeenCalled()); expect(screen.getByText('count 0')).toBeTruthy()
})
it('logs out when the live connection says the login is no longer valid', async () => {
  const { socket } = setUp()
  socket.fire('connect_error', new Error('timeout'))
  expect(socket.disconnect).not.toHaveBeenCalled(); expect(localStorage.getItem('snapsell.session')).not.toBeNull()
  socket.fire('connect_error', new Error('unauthorized'))
  await waitFor(() => expect(socket.disconnect).toHaveBeenCalled())
  expect(localStorage.getItem('snapsell.session')).toBeNull()
})
