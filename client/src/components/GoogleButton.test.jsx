import { it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import { SESSION_KEY } from '../session.js'
import GoogleButton, { loadGoogleScript } from './GoogleButton.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
afterEach(() => {
  delete window.google
  localStorage.clear()
  vi.restoreAllMocks()
})

function fakeGoogle() {
  const seen = { renderButton: [] }
  const google = { accounts: { id: {
    initialize: vi.fn((options) => { seen.initialize = options }),
    renderButton: vi.fn((element, options) => { seen.renderButton.push({ element, options }) }),
  } } }
  return { google, seen }
}
const page = (props) => <SessionProvider><MemoryRouter initialEntries={['/login']}><Routes>
  <Route path="/login" element={<GoogleButton {...props} />} /><Route path="/sell" element={<p>Sell page</p>} />
</Routes></MemoryRouter></SessionProvider>
const show = (props) => render(page(props))
const ready = async (seen) => waitFor(() => expect(seen.initialize).toBeTruthy())
const ok = { ok: true, status: 201, data: { token: 't', user: { id: '1', name: 'Priya' } } }
const refusedReply = { ok: false, status: 409, data: { error: 'An account with this email already exists. Log in with your password.' } }

it('shows nothing when Google sign-in is not set up', () => {
  const loadGoogle = vi.fn()
  for (const clientId of ['', '   ']) {
    const { container, unmount } = show({ clientId, loadGoogle })
    expect(container.textContent).toBe('')
    unmount()
  }
  expect(loadGoogle).not.toHaveBeenCalled()
})

it('draws Google\'s Continue with Google button in its box, sized to fit, with the trimmed client ID', async () => {
  const { google, seen } = fakeGoogle()
  const { container } = show({ clientId: ' abc.apps.googleusercontent.com ', loadGoogle: () => Promise.resolve(google) })
  await waitFor(() => expect(seen.renderButton).toHaveLength(1))
  expect(seen.initialize).toMatchObject({ client_id: 'abc.apps.googleusercontent.com', use_fedcm_for_button: true })
  expect(seen.renderButton[0].element).toBe(container.querySelector('.google-signin-button'))
  expect(seen.renderButton[0].options).toMatchObject({ text: 'continue_with', width: 200 })
  expect(screen.getByText('or')).toBeTruthy()
  expect(screen.getByText("By continuing with Google, you confirm you're 18 or older.")).toBeTruthy()
})

it('never draws the button wider than Google allows', async () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000)
  const { google, seen } = fakeGoogle()
  show({ clientId: 'abc', loadGoogle: () => Promise.resolve(google) })
  await waitFor(() => expect(seen.renderButton).toHaveLength(1))
  expect(seen.renderButton[0].options.width).toBe(400)
})

it('sets Google up once per page, however often the button comes back', async () => {
  const { google, seen } = fakeGoogle()
  const loadGoogle = () => Promise.resolve(google)
  const first = show({ clientId: 'abc', loadGoogle })
  await waitFor(() => expect(seen.renderButton).toHaveLength(1))
  first.unmount()
  show({ clientId: 'abc', loadGoogle })
  await waitFor(() => expect(seen.renderButton).toHaveLength(2))
  expect(google.accounts.id.initialize).toHaveBeenCalledTimes(1)
})

it('sends Google\'s answer to the server once, signs in and goes to the Sell page', async () => {
  const { google, seen } = fakeGoogle()
  let reply
  api.post.mockReturnValueOnce(new Promise((resolve) => { reply = resolve }))
  show({ clientId: 'abc', loadGoogle: () => Promise.resolve(google) })
  await ready(seen)
  act(() => { seen.initialize.callback({ credential: 'google-id-token' }) })
  act(() => { seen.initialize.callback({ credential: 'google-id-token' }) })
  expect(screen.getByRole('status').textContent).toBe('Signing you in…')
  await act(async () => reply(ok))
  expect(await screen.findByText('Sell page')).toBeTruthy()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith('/api/auth/google', { credential: 'google-id-token', isAdult: true })
})

it('shows the server\'s message when refused, and clears it on the next try', async () => {
  const { google, seen } = fakeGoogle()
  api.post.mockResolvedValueOnce(refusedReply).mockResolvedValueOnce(ok)
  show({ clientId: 'abc', loadGoogle: () => Promise.resolve(google) })
  await ready(seen)
  await act(() => seen.initialize.callback({ credential: 'first' }))
  expect(screen.getByRole('alert').textContent).toBe(refusedReply.data.error)
  expect(screen.queryByRole('status')).toBeNull()
  await act(() => seen.initialize.callback({ credential: 'second' }))
  expect(await screen.findByText('Sell page')).toBeTruthy()
})

it('does not sign in if the visitor has left the page before the server answers', async () => {
  const { google, seen } = fakeGoogle()
  let reply
  api.post.mockReturnValueOnce(new Promise((resolve) => { reply = resolve }))
  const { unmount } = show({ clientId: 'abc', loadGoogle: () => Promise.resolve(google) })
  await ready(seen)
  const pending = seen.initialize.callback({ credential: 'google-id-token' })
  unmount()
  reply(ok)
  await pending
  expect(localStorage.getItem(SESSION_KEY)).toBeNull()
})

it('says so when Google\'s script cannot load', async () => {
  show({ clientId: 'abc', loadGoogle: () => Promise.reject(new Error('blocked')) })
  expect(await screen.findByText("Google sign-in couldn't load. Please try again later.")).toBeTruthy()
})

it('adds Google\'s script once, and tries again after a failed load', async () => {
  const selector = 'script[src="https://accounts.google.com/gsi/client"]'
  const first = loadGoogleScript()
  expect(loadGoogleScript()).toBe(first)
  expect(document.querySelectorAll(selector)).toHaveLength(1)
  document.querySelector(selector).onerror()
  await expect(first).rejects.toThrow('Google sign-in script did not load')
  expect(document.querySelectorAll(selector)).toHaveLength(0)
  const second = loadGoogleScript()
  expect(document.querySelectorAll(selector)).toHaveLength(1)
  window.google = { accounts: { id: {} } }
  document.querySelector(selector).onload()
  await expect(second).resolves.toBe(window.google)
})
