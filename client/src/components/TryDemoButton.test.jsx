import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import TryDemoButton from './TryDemoButton.jsx'
import HomePage from '../pages/HomePage.jsx'
import LoginPage from '../pages/LoginPage.jsx'
import { api } from '../api.js'
import { loadSession, saveSession } from '../session.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const renderIt = () => render(<SessionProvider><MemoryRouter initialEntries={['/login']}><Routes>
  <Route path="/login" element={<TryDemoButton />} /><Route path="/" element={<p>Home page</p>} />
</Routes></MemoryRouter></SessionProvider>)
const renderPage = (page) => render(<SessionProvider><MemoryRouter>{page}</MemoryRouter></SessionProvider>)
const AGE_LINE = "By tapping Try demo, you confirm you're 18 or older."

it('starts a guest session and goes home', async () => {
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { token: 't', user: { id: 'g1', name: 'Guest 4821', guest: true } } })
  renderIt(); fireEvent.click(screen.getByRole('button', { name: 'Try demo' }))
  expect(await screen.findByText('Home page')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith('/api/auth/demo', {}); expect(loadSession().user).toEqual({ id: 'g1', name: 'Guest 4821', guest: true })
})
it('says it is starting, and shows an error', async () => {
  let finish; api.post.mockReturnValueOnce(new Promise((r) => { finish = r }))
  renderIt(); fireEvent.click(screen.getByRole('button', { name: 'Try demo' }))
  const busy = await screen.findByRole('button', { name: 'Starting demo…' }); expect(busy.disabled).toBe(true)
  finish({ ok: false, status: 429, data: { error: 'Too many tries. Please wait a few minutes.' } })
  expect(await screen.findByText('Too many tries. Please wait a few minutes.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Try demo' }).disabled).toBe(false)
})
it('shows the Try demo box on the Home page only when logged out', async () => {
  api.get.mockResolvedValue({ ok: true, status: 200, data: { listings: [], page: 1, hasMore: false } })
  renderPage(<HomePage />)
  expect(screen.getByRole('button', { name: 'Try demo' })).toBeTruthy()
  expect(screen.getByText('No sign-up needed. A guest account is made for you.')).toBeTruthy()
  expect(await screen.findByText('No listings yet.')).toBeTruthy()
})
it('hides the Try demo box on the Home page when logged in', async () => {
  saveSession({ token: 't', user: { id: 'u1', name: 'Asha' } })
  api.get.mockResolvedValue({ ok: true, status: 200, data: { listings: [], page: 1, hasMore: false } })
  renderPage(<HomePage />)
  expect(await screen.findByText('No listings yet.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Try demo' })).toBeNull()
})
it('shows Just looking? and Try demo on the Log in page', () => {
  renderPage(<LoginPage />)
  expect(screen.getByText('Just looking?')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Try demo' })).toBeTruthy()
})
it('hides the Try demo box on the Log in page when logged in', () => {
  saveSession({ token: 't', user: { id: 'u1', name: 'Asha' } })
  renderPage(<LoginPage />)
  expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
  expect(screen.queryByText('Just looking?')).toBeNull(); expect(screen.queryByRole('button', { name: 'Try demo' })).toBeNull()
})
it("asks guests to confirm they're 18 or older, under the button on the Home and Log in pages", async () => {
  api.get.mockResolvedValue({ ok: true, status: 200, data: { listings: [], page: 1, hasMore: false } })
  const home = renderPage(<HomePage />)
  expect(screen.getByRole('button', { name: 'Try demo' }).nextElementSibling.textContent).toBe(AGE_LINE)
  expect(screen.getByText(AGE_LINE)).toBeTruthy()
  expect(await screen.findByText('No listings yet.')).toBeTruthy()
  home.unmount()
  renderPage(<LoginPage />)
  expect(screen.getByRole('button', { name: 'Try demo' }).nextElementSibling.textContent).toBe(AGE_LINE)
  expect(screen.getByText(AGE_LINE)).toBeTruthy()
})
