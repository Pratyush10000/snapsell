import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import MyListingsPage from './MyListingsPage.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const item = (i) => ({ id: `l${i}`, title: `Item ${i}`, price: 100, category: 'Other', condition: 'Good', description: 'd',
  sellerName: 'Asha', photo: { thumbUrl: `t${i}`, fullUrl: `f${i}` }, createdAt: '2026-11-27' })

it('deletes a listing after confirming', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(1)] } })
  api.del.mockResolvedValueOnce({ ok: true, status: 204, data: null })
  render(<MemoryRouter><MyListingsPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  await vi.waitFor(() => expect(screen.queryByText('Item 1')).toBeNull())
  expect(api.del).toHaveBeenCalledWith('/api/listings/l1')
})
it('keeps the listing when not confirmed', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false)
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(1)] } })
  render(<MemoryRouter><MyListingsPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(api.del).not.toHaveBeenCalled(); expect(screen.getByText('Item 1')).toBeTruthy()
})
