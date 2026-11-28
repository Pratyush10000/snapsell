import { it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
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

const reply = (listings, extra = {}) => ({ ok: true, status: 200, data: { listings, page: 1, hasMore: false, ...extra } })
const understood = (words, maxPrice = null, cheapestFirst = false) => ({ understood: { words, maxPrice, cheapestFirst } })
const at = (path) => render(<MemoryRouter initialEntries={[path]}><HomePage /></MemoryRouter>)
const searchFor = (text) => {
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
}

it('searches when the form is sent and shows what was understood', async () => {
  api.get.mockResolvedValueOnce(reply([item(1)]))
  api.get.mockResolvedValueOnce(reply([{ ...item(2), title: 'Wooden study table' }], understood(['study', 'table'], 3000, true)))
  at('/'); await screen.findByText('Item 1')
  expect(screen.getByLabelText('Search').placeholder).toBe('Try: cheap study table, chair under 1000')
  searchFor('cheap study table under 3000')
  expect(await screen.findByText('Wooden study table')).toBeTruthy()
  expect(api.get).toHaveBeenLastCalledWith('/api/listings?q=cheap%20study%20table%20under%203000&page=1')
  expect(screen.getByText('Results for "study table" · up to ₹3,000 · cheapest first')).toBeTruthy()
  expect(screen.queryByText('Item 1')).toBeNull()
})
it('loads more results for the same search and shows the search in the box', async () => {
  api.get.mockResolvedValueOnce(reply(Array.from({ length: 20 }, (_, i) => item(i)), { hasMore: true, ...understood(['chair']) }))
  api.get.mockResolvedValueOnce({ ok: true, status: 200, data: { listings: [item(20)], page: 2, hasMore: false, ...understood(['chair']) } })
  at('/?q=chair')
  expect(screen.getByLabelText('Search').value).toBe('chair')
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }))
  expect(await screen.findByText('Item 20')).toBeTruthy()
  expect(api.get.mock.calls.map((call) => call[0])).toEqual(['/api/listings?q=chair&page=1', '/api/listings?q=chair&page=2'])
})
it('says when nothing matches and can show all listings again', async () => {
  api.get.mockResolvedValueOnce(reply([], understood(['xylophone'])))
  api.get.mockResolvedValueOnce(reply([item(1)]))
  at('/?q=xylophone')
  expect(await screen.findByText('No listings match "xylophone".')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show all listings' }))
  expect(await screen.findByText('Item 1')).toBeTruthy()
  expect(api.get).toHaveBeenLastCalledWith('/api/listings?page=1'); expect(screen.getByLabelText('Search').value).toBe('')
})
it('shows all listings for a blank search', async () => {
  api.get.mockResolvedValueOnce(reply([item(1)], understood(['chair']))); api.get.mockResolvedValueOnce(reply([item(2)]))
  at('/?q=chair'); await screen.findByText('Item 1')
  searchFor('   ')
  expect(await screen.findByText('Item 2')).toBeTruthy(); expect(api.get).toHaveBeenLastCalledWith('/api/listings?page=1')
})
it('says "All listings" when only a price was understood', async () => {
  api.get.mockResolvedValueOnce(reply([item(1)], understood([], 500)))
  at('/?q=under%20500')
  expect(await screen.findByText('All listings · up to ₹500')).toBeTruthy()
})
it('sends odd characters safely', async () => {
  api.get.mockResolvedValueOnce(reply([item(1)])); api.get.mockResolvedValueOnce(reply([], understood(['table', 'chair', '2'])))
  at('/'); await screen.findByText('Item 1')
  searchFor('table & chair #2')
  await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/api/listings?q=table%20%26%20chair%20%232&page=1'))
})
it('shows only the newest search when an older reply arrives late', async () => {
  api.get.mockResolvedValueOnce(reply([item(1)]))
  let finishOld; api.get.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve }))
  api.get.mockResolvedValueOnce(reply([{ ...item(3), title: 'Office chair' }], understood(['chair'])))
  at('/'); await screen.findByText('Item 1')
  searchFor('table'); searchFor('chair')
  expect(await screen.findByText('Office chair')).toBeTruthy()
  finishOld(reply([{ ...item(2), title: 'Study table' }], understood(['table'])))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(screen.queryByText('Study table')).toBeNull(); expect(screen.getByText('Office chair')).toBeTruthy()
  expect(screen.getByText('Results for "chair"')).toBeTruthy()
})
it('offers example searches that run when tapped, and hides them during a search', async () => {
  api.get.mockResolvedValueOnce(reply([item(1)]))
  api.get.mockResolvedValueOnce(reply([{ ...item(2), title: 'Mountain bike' }], understood(['cycle'], 5000)))
  at('/'); await screen.findByText('Item 1')
  const links = screen.getAllByRole('link', { name: /^(cheap study table|cycle under 5000|gym)$/ })
  expect(links.map((a) => a.getAttribute('href'))).toEqual(['/?q=cheap%20study%20table', '/?q=cycle%20under%205000', '/?q=gym'])
  fireEvent.click(screen.getByRole('link', { name: 'cycle under 5000' }))
  expect(await screen.findByText('Mountain bike')).toBeTruthy()
  expect(api.get).toHaveBeenLastCalledWith('/api/listings?q=cycle%20under%205000&page=1')
  expect(screen.queryByRole('link', { name: 'gym' })).toBeNull()
})
