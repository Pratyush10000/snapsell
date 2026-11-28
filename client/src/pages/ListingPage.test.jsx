import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import ListingPage from './ListingPage.jsx'
import { api } from '../api.js'
import { saveSession } from '../session.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const listing = { id: 'l1', title: 'Wooden study table', price: 1500, category: 'Furniture', condition: 'Good', description: 'Solid wood.',
  sellerName: 'Sam', sellerId: 'u-seller', photo: null, createdAt: '2026-11-27' }
const show = () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: listing })
  render(<SessionProvider><MemoryRouter initialEntries={['/listings/l1']}><Routes>
    <Route path="/listings/:id" element={<ListingPage />} />
    <Route path="/messages/:id" element={<p>Conversation page</p>} />
  </Routes></MemoryRouter></SessionProvider>)
}
const logIn = (id) => saveSession({ token: 'tok', user: { id, name: 'Someone' } })

it('asks a logged-out visitor to log in to chat', async () => {
  show()
  expect((await screen.findByRole('link', { name: 'Log in to chat with the seller' })).getAttribute('href')).toBe('/login')
  expect(screen.queryByRole('button', { name: 'Chat with seller' })).toBeNull()
})
it('starts a chat and opens it', async () => {
  logIn('u-buyer'); api.post.mockResolvedValueOnce({ ok: true, status: 200, data: { id: 'c1' } })
  show(); fireEvent.click(await screen.findByRole('button', { name: 'Chat with seller' }))
  expect(await screen.findByText('Conversation page')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith('/api/conversations', { listingId: 'l1' })
})
it('shows no chat button on your own listing', async () => {
  logIn('u-seller'); show(); await screen.findByText('Wooden study table')
  expect(screen.queryByRole('button', { name: 'Chat with seller' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Log in to chat with the seller' })).toBeNull()
})
it('shows the error when the chat cannot start', async () => {
  logIn('u-buyer'); api.post.mockResolvedValueOnce({ ok: false, status: 404, data: { error: 'Listing not found.' } })
  show(); fireEvent.click(await screen.findByRole('button', { name: 'Chat with seller' }))
  expect(await screen.findByText('Listing not found.')).toBeTruthy()
})

const showWith = (priceCheck) => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { ...listing, priceCheck } })
  render(<SessionProvider><MemoryRouter initialEntries={['/listings/l1']}><Routes>
    <Route path="/listings/:id" element={<ListingPage />} />
  </Routes></MemoryRouter></SessionProvider>)
}

it('shows the price tag and the similar range it is based on', async () => {
  showWith({ label: 'Fair price', basis: 'listings', count: 5, low: 800, middle: 1000, high: 1200 })
  expect((await screen.findByText('Fair price')).className).toBe('price-tag')
  expect(screen.getByText('Similar items here: ₹800–₹1,200 (5 listings).')).toBeTruthy()
})
it('shows one price when the similar listings all cost the same', async () => {
  showWith({ label: 'Good price', basis: 'listings', count: 3, low: 1000, middle: 1000, high: 1000 })
  expect(await screen.findByText('Similar items here: ₹1,000 (3 listings).')).toBeTruthy()
})
it("says when the tag is based on the AI's estimate", async () => {
  showWith({ label: 'Above usual', basis: 'ai', estimate: 1000 })
  expect(await screen.findByText('Above usual')).toBeTruthy()
  expect(screen.getByText("Compared with our AI's estimate: ₹1,000.")).toBeTruthy()
})
it('shows no tag without a price check', async () => {
  showWith(null)
  await screen.findByText('Wooden study table')
  expect(screen.queryByText(/Similar items here|AI's estimate|Good price|Fair price|Above usual/)).toBeNull()
})
