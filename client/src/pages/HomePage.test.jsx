import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import HomePage from './HomePage.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const item = (i) => ({ id: `l${i}`, title: `Item ${i}`, price: 100, category: 'Other', condition: 'Good', description: 'd',
  sellerName: 'Asha', photo: { thumbUrl: `t${i}`, fullUrl: `f${i}` }, createdAt: '2026-11-27' })

it('shows listings and loads more', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: Array.from({ length: 20 }, (_, i) => item(i)), page: 1, hasMore: true } })
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(20)], page: 2, hasMore: false } })
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
  expect(await screen.findByText('Item 20')).toBeTruthy()
  expect(api.get).toHaveBeenLastCalledWith('/api/listings?page=2')
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
})
it('shows a listing only once when the next page repeats it', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: Array.from({ length: 20 }, (_, i) => item(i)), page: 1, hasMore: true } })
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(19), item(20)], page: 2, hasMore: false } })
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
  expect(await screen.findByText('Item 20')).toBeTruthy()
  expect(screen.getAllByText('Item 19')).toHaveLength(1)
})
it('says when there are no listings', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [], page: 1, hasMore: false } })
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  expect(await screen.findByText('No listings yet.')).toBeTruthy()
})
it('shows a placeholder when a listing has no photo', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [{ ...item(1), photo: null }], page: 1, hasMore: false } })
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  expect(await screen.findByText('No photo')).toBeTruthy()
})
it('lets you try again after the first load fails', async () => {
  api.get.mockResolvedValueOnce({ ok: false, status: 0, data: null })
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(1)], page: 1, hasMore: false } })
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Item 1')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
})
it('lets you try again after Load more fails', async () => {
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(1)], page: 1, hasMore: true } })
  api.get.mockResolvedValueOnce({ ok: false, status: 0, data: null })
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(2)], page: 2, hasMore: false } })
  render(<MemoryRouter><HomePage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Item 2')).toBeTruthy()
  expect(api.get).toHaveBeenLastCalledWith('/api/listings?page=2')
})
