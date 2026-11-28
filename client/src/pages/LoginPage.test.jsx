import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import LoginPage from './LoginPage.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const show = () => render(<SessionProvider><MemoryRouter initialEntries={['/login']}><Routes>
  <Route path="/login" element={<LoginPage />} /><Route path="/sell" element={<p>Sell page</p>} />
</Routes></MemoryRouter></SessionProvider>)
const fill = () => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'asha@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password' } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
}
it('logs in and goes to the Sell page', async () => {
  api.post.mockResolvedValueOnce({ ok: true, status: 200, data: { token: 't', user: { id: '1', name: 'Asha' } } })
  show(); fill()
  expect(await screen.findByText('Sell page')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith('/api/auth/login', { email: 'asha@example.com', password: 'long-password' })
})
it('shows the wrong-password message', async () => {
  api.post.mockResolvedValueOnce({ ok: false, status: 401, data: { error: 'Email or password is wrong.' } })
  show(); fill()
  expect(await screen.findByText('Email or password is wrong.')).toBeTruthy()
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
