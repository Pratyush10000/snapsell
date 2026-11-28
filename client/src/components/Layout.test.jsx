import { it, expect, vi } from 'vitest'
import { render, screen, act, within } from '@testing-library/react'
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
it('shows the guest banner only to guests', async () => {
  saveSession({ token: 't', user: { id: 'g1', name: 'Guest 4821', guest: true } })
  const first = render(<SessionProvider><ChatProvider connect={() => ({ on() {}, off() {}, disconnect() {} })}><MemoryRouter><Layout><p>page</p></Layout></MemoryRouter></ChatProvider></SessionProvider>)
  const banner = screen.getByText("You're using a guest account. Everything you add is removed after 24 hours.").closest('.guest-banner')
  expect(banner).toBeTruthy()
  expect(within(banner).getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/signup')
  expect(screen.getAllByRole('link', { name: 'Sign up' })).toHaveLength(1)
  expect(within(banner).getByText("To try chat, message any listing from SnapSell Samples: its demo seller replies automatically. Guest listings aren't moved to a new account.")).toBeTruthy()
  first.unmount()
  saveSession({ token: 't', user: { id: 'u1', name: 'Asha' } })
  renderLayout()
  expect(screen.queryByText(/guest account/)).toBeNull()
})
