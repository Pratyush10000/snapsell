import { it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import { ChatProvider } from '../chat/ChatContext.jsx'
import Layout from './Layout.jsx'
import { saveSession } from '../session.js'

function renderLayout() {
  const handlers = {}
  const socket = { on: (event, fn) => { (handlers[event] ??= []).push(fn) }, off() {}, disconnect() {} }
  render(<SessionProvider><ChatProvider connect={() => socket}><MemoryRouter><Layout><p>page</p></Layout></MemoryRouter></ChatProvider></SessionProvider>)
  return (event, data) => act(() => { for (const fn of handlers[event] ?? []) fn(data) })
}
it('hides Messages when logged out', () => {
  renderLayout()
  expect(screen.queryByRole('link', { name: /^Messages/ })).toBeNull()
})
it('shows Messages with the unread count when logged in', async () => {
  saveSession({ token: 'tok', user: { id: 'u1', name: 'Asha' } })
  const fire = renderLayout()
  expect(screen.getByRole('link', { name: 'Messages' }).getAttribute('href')).toBe('/messages')
  fire('unread', { count: 2 })
  expect(await screen.findByRole('link', { name: 'Messages (2)' })).toBeTruthy()
})
