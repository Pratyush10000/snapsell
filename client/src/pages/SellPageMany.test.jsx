import { it, expect, vi, afterEach } from 'vitest'
import { render as rtlRender, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import SellPage from './SellPage.jsx'
import { api } from '../api.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
vi.mock('../photo/fingerprint.js', () => ({ fingerprintFile: vi.fn(async () => 'f'.repeat(64)) }))
vi.mock('../photo/shrink.js', async (orig) => ({ ...(await orig()), shrinkToJpeg: vi.fn(async () => new Blob(['jpeg'])) }))
const render = () => rtlRender(<SessionProvider><MemoryRouter initialEntries={['/sell']}><Routes>
  <Route path="/sell" element={<SellPage />} /><Route path="/listings/:id" element={<p>Listing page</p>} />
</Routes></MemoryRouter></SessionProvider>)
const ANSWER = { title: 'Wooden study table', description: 'Solid wood, 2 drawers.', category: 'Furniture', condition: 'Good', price: 1500 }
const BOTTLE = { title: 'Steel water bottle', description: 'One litre, no dents.', category: 'Other', condition: 'Fair', price: 250 }
const lists = { ok: true, status: 200, data: { categories: ['Furniture', 'Other'], conditions: ['Good', 'Fair'] } }
const draft = (n, fields, extra = {}) => ({ item: n, fields, blankFields: [], closeUp: { thumbUrl: `ct${n}`, fullUrl: `cf${n}` }, listingId: null, ...extra })
const readMany = (items, extra = {}) => ({ ok: true, status: 200, data: { analysisId: 'a9', mode: 'many', provider: 'gemini', photo: { thumbUrl: 't', fullUrl: 'f' }, items, message: null, ...extra } })
const NONE = 'We couldn\'t find separate items in this photo. Try "One item" instead.'
const card = (n) => screen.getByRole('group', { name: `Item ${n}` })
const choosePhoto = async () => {
  await waitFor(() => expect(screen.getByLabelText('Choose a photo').disabled).toBe(false))
  fireEvent.change(screen.getByLabelText('Choose a photo'), { target: { files: [new File(['raw'], 'IMG_1.jpg', { type: 'image/jpeg' })] } })
}
const showMany = async (reply) => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(reply)
  render(); fireEvent.click(screen.getByLabelText('Several items (a shelf or a room)')); await choosePhoto()
}

it('starts on one item, and sends the choice with the photo', async () => {
  api.get.mockResolvedValueOnce(lists)
  api.postForm.mockResolvedValueOnce({ ok: true, status: 200, data: { analysisId: 'a1', fields: ANSWER, blankFields: [], provider: 'gemini', photo: { thumbUrl: 't', fullUrl: 'f' }, message: null } })
  api.postForm.mockResolvedValueOnce(readMany([draft(0, ANSWER)]))
  render()
  expect(screen.getByLabelText('One item').checked).toBe(true); expect(screen.getByText("What's in your photo?")).toBeTruthy()
  await choosePhoto(); await screen.findByLabelText('Title')
  expect(api.postForm.mock.calls[0][1].get('mode')).toBe('one')
  fireEvent.click(screen.getByLabelText('Several items (a shelf or a room)')); await choosePhoto()
  await screen.findByText('We found 1 item.'); expect(api.postForm.mock.calls[1][1].get('mode')).toBe('many')
})
it('shows the whole photo and a card for each item, with no background removal', async () => {
  await showMany(readMany([draft(0, ANSWER), draft(1, BOTTLE)]))
  expect(await screen.findByText('We found 2 items.')).toBeTruthy()
  expect(screen.getByText('Check each one, then post the ones you want to sell.')).toBeTruthy()
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t')
  expect(within(card(1)).getByAltText('Photo of item 1').getAttribute('src')).toBe('ct0')
  expect(within(card(1)).getByLabelText('Title').value).toBe('Wooden study table')
  expect(within(card(2)).getByLabelText('Price ₹').value).toBe('250')
  expect(screen.queryByRole('button', { name: 'Remove background' })).toBeNull()
})
it('posts one item with its close-up and marks only that card posted', async () => {
  await showMany(readMany([draft(0, ANSWER), draft(1, BOTTLE)])); await screen.findByText('We found 2 items.')
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l7' } })
  fireEvent.change(within(card(1)).getByLabelText('Title'), { target: { value: 'Teak study table' } })
  fireEvent.click(within(card(1)).getByRole('button', { name: 'Post this item' }))
  expect(await within(card(1)).findByText('Posted.')).toBeTruthy()
  expect(within(card(1)).getByRole('link', { name: 'View listing' }).getAttribute('href')).toBe('/listings/l7')
  expect(api.post).toHaveBeenCalledWith('/api/listings', { analysisId: 'a9', item: 0, ...ANSWER, title: 'Teak study table', closeUp: true })
  expect(within(card(1)).queryByLabelText('Title')).toBeNull(); expect(within(card(2)).getByLabelText('Title')).toBeTruthy()
  expect(screen.queryByText('Listing page')).toBeNull()
})
it('uses the whole photo when the seller ticks the box', async () => {
  await showMany(readMany([draft(0, ANSWER)])); await screen.findByText('We found 1 item.')
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l7' } })
  fireEvent.click(within(card(1)).getByLabelText('Use the whole photo instead'))
  expect(within(card(1)).getByAltText('Photo of item 1').getAttribute('src')).toBe('t')
  fireEvent.click(within(card(1)).getByRole('button', { name: 'Post this item' }))
  await within(card(1)).findByText('Posted.')
  expect(api.post).toHaveBeenCalledWith('/api/listings', { analysisId: 'a9', item: 0, ...ANSWER, closeUp: false })
})
it('says when an item has no close-up, and posts it with the whole photo', async () => {
  await showMany(readMany([draft(0, ANSWER, { closeUp: null })])); await screen.findByText('We found 1 item.')
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l7' } })
  expect(within(card(1)).getByText('This item uses the whole photo.')).toBeTruthy()
  expect(within(card(1)).queryByLabelText('Use the whole photo instead')).toBeNull()
  expect(within(card(1)).getByAltText('Photo of item 1').getAttribute('src')).toBe('t')
  fireEvent.click(within(card(1)).getByRole('button', { name: 'Post this item' }))
  await within(card(1)).findByText('Posted.')
  expect(api.post).toHaveBeenCalledWith('/api/listings', { analysisId: 'a9', item: 0, ...ANSWER, closeUp: false })
})
it('shows items posted earlier as posted', async () => {
  await showMany(readMany([draft(0, ANSWER, { listingId: 'l3' }), draft(1, BOTTLE)])); await screen.findByText('We found 2 items.')
  expect(within(card(1)).getByText('Posted.')).toBeTruthy()
  expect(within(card(1)).getByRole('link', { name: 'View listing' }).getAttribute('href')).toBe('/listings/l3')
  expect(within(card(1)).queryByLabelText('Title')).toBeNull(); expect(within(card(2)).getByLabelText('Title')).toBeTruthy()
})
it('shows a post error on that card only', async () => {
  await showMany(readMany([draft(0, ANSWER), draft(1, BOTTLE)])); await screen.findByText('We found 2 items.')
  api.post.mockResolvedValueOnce({ ok: false, status: 400, data: { error: 'Please fix the highlighted fields.', fields: { price: 'Please enter a price in whole rupees (0 to 10,00,000).' } } })
  fireEvent.click(within(card(1)).getByRole('button', { name: 'Post this item' }))
  expect(await within(card(1)).findByText('Please fix the highlighted fields.')).toBeTruthy()
  expect(within(card(1)).getByText('Please enter a price in whole rupees (0 to 10,00,000).')).toBeTruthy()
  expect(within(card(2)).queryByRole('alert')).toBeNull()
})
it("disables only the posting card's button", async () => {
  await showMany(readMany([draft(0, ANSWER), draft(1, BOTTLE)])); await screen.findByText('We found 2 items.')
  api.post.mockReturnValueOnce(new Promise(() => {}))
  fireEvent.click(within(card(1)).getByRole('button', { name: 'Post this item' }))
  await waitFor(() => expect(within(card(1)).getByRole('button', { name: 'Post this item' }).disabled).toBe(true))
  expect(within(card(2)).getByRole('button', { name: 'Post this item' }).disabled).toBe(false)
})
it('shows the message and no cards when no items were found', async () => {
  await showMany(readMany([], { message: NONE }))
  expect(await screen.findByText(NONE)).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Item 1' })).toBeNull(); expect(screen.queryByText(/We found/)).toBeNull()
})
it('says it is finding the items while reading, and the choice is locked', async () => {
  api.get.mockResolvedValueOnce(lists); let finish; api.postForm.mockReturnValueOnce(new Promise((r) => { finish = r }))
  render(); fireEvent.click(screen.getByLabelText('Several items (a shelf or a room)')); await choosePhoto()
  expect(await screen.findByText('Finding the items in your photo…')).toBeTruthy()
  expect(screen.getByLabelText('One item').disabled).toBe(true)
  finish(readMany([draft(0, ANSWER)])); expect(await screen.findByText('We found 1 item.')).toBeTruthy()
})
it('changing the choice clears the page', async () => {
  await showMany(readMany([draft(0, ANSWER)])); await screen.findByText('We found 1 item.')
  fireEvent.click(screen.getByLabelText('One item'))
  expect(screen.queryByRole('group', { name: 'Item 1' })).toBeNull(); expect(screen.queryByAltText('Your photo')).toBeNull()
  expect(screen.queryByLabelText('Title')).toBeNull()
})
it('ignores a late post reply after another photo is read', async () => {
  await showMany(readMany([draft(0, ANSWER)])); await screen.findByText('We found 1 item.')
  let finish; api.post.mockReturnValueOnce(new Promise((r) => { finish = r }))
  fireEvent.click(within(card(1)).getByRole('button', { name: 'Post this item' }))
  api.postForm.mockResolvedValueOnce(readMany([draft(0, BOTTLE)], { analysisId: 'b2' })); await choosePhoto()
  await waitFor(() => expect(within(card(1)).getByLabelText('Title').value).toBe('Steel water bottle'))
  finish({ ok: true, status: 201, data: { id: 'l7' } }); await new Promise((r) => setTimeout(r, 0))
  expect(screen.queryByText('Posted.')).toBeNull(); expect(within(card(1)).getByLabelText('Title')).toBeTruthy()
})

const hintFor = (path) => ({ ok: true, status: 200, data: { similar: null, estimate: path.includes('item=1') ? 250 : 1500, bands: null } })

it('shows a price hint under the one-item form and on every item card', async () => {
  api.get.mockImplementation((path) => Promise.resolve(path === '/api/lists' ? lists : hintFor(path)))
  api.postForm.mockResolvedValueOnce({ ok: true, status: 200, data: { analysisId: 'a1', fields: ANSWER, blankFields: [], provider: 'gemini', photo: { thumbUrl: 't', fullUrl: 'f' }, message: null } })
  api.postForm.mockResolvedValueOnce(readMany([draft(0, ANSWER), draft(1, BOTTLE)]))
  render()
  await choosePhoto()
  expect(await screen.findByText("Our AI's estimate: ₹1,500.", {}, { timeout: 2000 })).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Several items (a shelf or a room)')); await choosePhoto()
  await screen.findByRole('group', { name: 'Item 1' })
  expect(await within(card(1)).findByText("Our AI's estimate: ₹1,500.", {}, { timeout: 2000 })).toBeTruthy()
  expect(await within(card(2)).findByText("Our AI's estimate: ₹250.", {}, { timeout: 2000 })).toBeTruthy()
  api.get.mockReset()
})
afterEach(() => { vi.unstubAllGlobals() })
it('uses the shelf sample photo in several-items mode', async () => {
  const fetchSpy = vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), blob: async () => new Blob(['sample'], { type: 'image/jpeg' }) }))
  vi.stubGlobal('fetch', fetchSpy)
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readMany([draft(0, ANSWER)]))
  render(); fireEvent.click(screen.getByLabelText('Several items (a shelf or a room)'))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Use a sample photo' }).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Use a sample photo' }))
  expect(await screen.findByText('We found 1 item.')).toBeTruthy()
  expect(fetchSpy).toHaveBeenCalledWith('/samples/shelf-plants-shakers.jpg'); expect(api.postForm.mock.calls[0][1].get('mode')).toBe('many')
})
