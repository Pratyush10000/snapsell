import { it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import PriceHint from './PriceHint.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
const ok = (data) => ({ ok: true, status: 200, data })
const RANGE = { similar: { count: 5, low: 800, middle: 1000, high: 1200 }, estimate: 1100, bands: { goodAtMost: 800, aboveAtLeast: 1250 } }
const hint = (props = {}) => <PriceHint analysisId="a1" title="Wooden study table" category="Furniture" price="1000" {...props} />
const URL = '/api/listings/price-check?analysisId=a1&title=Wooden+study+table&category=Furniture'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

it('asks once, after a short pause, with the draft details', async () => {
  api.get.mockResolvedValue(ok(RANGE))
  render(hint()); expect(api.get).not.toHaveBeenCalled()
  expect(await screen.findByText('Similar items here: ₹800–₹1,200 (5 listings).', {}, { timeout: 2000 })).toBeTruthy()
  expect(api.get).toHaveBeenCalledTimes(1); expect(api.get).toHaveBeenCalledWith(URL)
})
it('labels the typed price on the page without asking again', async () => {
  api.get.mockResolvedValue(ok(RANGE))
  const { rerender } = render(hint())
  expect(await screen.findByText('Buyers will see: Fair price', {}, { timeout: 2000 })).toBeTruthy()
  rerender(hint({ price: '800' })); expect(screen.getByText('Buyers will see: Good price')).toBeTruthy()
  rerender(hint({ price: '1250' })); expect(screen.getByText('Buyers will see: Above usual')).toBeTruthy()
  for (const price of ['', '12.5', 'abc']) { rerender(hint({ price })); expect(screen.queryByText(/Buyers will see/)).toBeNull() }
  await wait(700); expect(api.get).toHaveBeenCalledTimes(1)
})
it("falls back to the AI's estimate", async () => {
  api.get.mockResolvedValue(ok({ similar: null, estimate: 1000, bands: { goodAtMost: 800, aboveAtLeast: 1250 } }))
  render(hint())
  expect(await screen.findByText("Our AI's estimate: ₹1,000.", {}, { timeout: 2000 })).toBeTruthy()
  expect(screen.queryByText(/Similar items here/)).toBeNull()
})
it('shows one price when the range is a single price', async () => {
  api.get.mockResolvedValue(ok({ similar: { count: 3, low: 1000, middle: 1000, high: 1000 }, estimate: null, bands: { goodAtMost: 800, aboveAtLeast: 1250 } }))
  render(hint())
  expect(await screen.findByText('Similar items here: ₹1,000 (3 listings).', {}, { timeout: 2000 })).toBeTruthy()
})
it('shows nothing when there is nothing to compare, or the request fails', async () => {
  for (const reply of [ok({ similar: null, estimate: null, bands: null }), { ok: false, status: 500, data: null }, undefined]) {
    api.get.mockReset(); api.get.mockResolvedValue(reply)
    const { container, unmount } = render(hint())
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1), { timeout: 2000 }); await wait(0)
    expect(container.textContent).toBe(''); unmount()
  }
})
it('sends the item number for a card', async () => {
  api.get.mockResolvedValue(ok(RANGE))
  render(hint({ item: 2 }))
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/listings/price-check?analysisId=a1&item=2&title=Wooden+study+table&category=Furniture'), { timeout: 2000 })
})
it('asks again only after typing stops', async () => {
  api.get.mockResolvedValue(ok(RANGE))
  const { rerender } = render(hint())
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1), { timeout: 2000 })
  for (const title of ['Wooden study tab', 'Wooden study tabl', 'Wooden study table top']) { rerender(hint({ title })); await wait(100) }
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2), { timeout: 2000 })
  await wait(700); expect(api.get).toHaveBeenCalledTimes(2)
  expect(api.get.mock.calls[1][0]).toBe('/api/listings/price-check?analysisId=a1&title=Wooden+study+table+top&category=Furniture')
})
it('ignores a late reply', async () => {
  let finishFirst; api.get.mockReturnValueOnce(new Promise((r) => { finishFirst = r }))
  api.get.mockResolvedValueOnce(ok({ similar: null, estimate: 2000, bands: { goodAtMost: 1600, aboveAtLeast: 2500 } }))
  const { rerender } = render(hint())
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1), { timeout: 2000 })
  rerender(hint({ category: 'Other' }))
  expect(await screen.findByText("Our AI's estimate: ₹2,000.", {}, { timeout: 2000 })).toBeTruthy()
  finishFirst(ok(RANGE)); await wait(0)
  expect(screen.queryByText(/Similar items here/)).toBeNull(); expect(screen.getByText("Our AI's estimate: ₹2,000.")).toBeTruthy()
})
