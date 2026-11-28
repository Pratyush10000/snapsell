import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import { loadSession } from '../session.js'
import SignupPage from './SignupPage.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const show = () => render(<SessionProvider><MemoryRouter initialEntries={['/signup']}><Routes>
  <Route path="/signup" element={<SignupPage />} /><Route path="/sell" element={<p>Sell page</p>} />
</Routes></MemoryRouter></SessionProvider>)
const fill = () => {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Asha' } })
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'asha@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password' } })
}

it('starts with the 18-or-older box unticked', () => { show(); expect(screen.getByLabelText("I'm 18 or older").checked).toBe(false) })
it('sends the four fields, signs in and goes to the Sell page', async () => {
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { token: 't', user: { id: '1', name: 'Asha' } } })
  show(); fill(); fireEvent.click(screen.getByLabelText("I'm 18 or older")); fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
  expect(await screen.findByText('Sell page')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith('/api/auth/signup', { name: 'Asha', email: 'asha@example.com', password: 'long-password', isAdult: true })
  expect(loadSession().token).toBe('t')
})
it("shows the server's message", async () => {
  api.post.mockResolvedValueOnce({ ok: false, status: 409, data: { error: 'An account with this email already exists.' } })
  show(); fill(); fireEvent.click(screen.getByRole('button', { name: 'Sign up' }))
  expect(await screen.findByText('An account with this email already exists.')).toBeTruthy()
})
it('offers Continue with Google only when it is set up', () => {
  const first = show()
  expect(screen.queryByText("By continuing with Google, you confirm you're 18 or older.")).toBeNull()
  first.unmount()
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'abc.apps.googleusercontent.com')
  show()
  expect(screen.getByText("By continuing with Google, you confirm you're 18 or older.")).toBeTruthy()
  vi.unstubAllEnvs()
})
