import { it, expect, vi, afterEach } from 'vitest'
import { render as rtlRender, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { SessionProvider } from '../SessionContext.jsx'
import SellPage from './SellPage.jsx'
import { api } from '../api.js'
import { fingerprintFile } from '../photo/fingerprint.js'
import { shrinkToJpeg, UnreadablePhotoError } from '../photo/shrink.js'

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { post: vi.fn(), get: vi.fn(), postForm: vi.fn(), del: vi.fn() } }))
vi.mock('../photo/fingerprint.js', () => ({ fingerprintFile: vi.fn(async () => 'f'.repeat(64)) }))
vi.mock('../photo/shrink.js', async (orig) => ({ ...(await orig()), shrinkToJpeg: vi.fn(async () => new Blob(['jpeg'])) }))
const render = () => rtlRender(<SessionProvider><MemoryRouter initialEntries={['/sell']}><Routes>
  <Route path="/sell" element={<SellPage />} /><Route path="/listings/:id" element={<p>Listing page</p>} />
</Routes></MemoryRouter></SessionProvider>)
const ANSWER = { title: 'Wooden study table', description: 'Solid wood, 2 drawers.', category: 'Furniture', condition: 'Good', price: 1500 }
const lists = { ok: true, status: 200, data: { categories: ['Furniture', 'Other'], conditions: ['Good', 'Fair'] } }
const readOk = { ok: true, status: 200, data: { analysisId: 'a1', fields: ANSWER, blankFields: [], provider: 'gemini', photo: { thumbUrl: 't', fullUrl: 'f' }, message: null } }
const pick = async () => {
  await waitFor(() => expect(screen.getByLabelText('Choose a photo').disabled).toBe(false))
  fireEvent.change(screen.getByLabelText('Choose a photo'), { target: { files: [new File(['raw'], 'IMG_1.jpg', { type: 'image/jpeg' })] } })
}

it('reads the photo, shows progress and fills the form', async () => {
  api.get.mockResolvedValueOnce(lists); let finish; api.postForm.mockReturnValueOnce(new Promise((r) => { finish = r }))
  render(); await pick()
  expect(await screen.findByText('Reading your photo…')).toBeTruthy(); expect(screen.getByLabelText('Choose a photo').disabled).toBe(true)
  finish(readOk)
  expect((await screen.findByLabelText('Title')).value).toBe('Wooden study table'); expect(screen.getByLabelText('Price ₹').value).toBe('1500')
})
it('shows the read photo above the form', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  render(); await pick()
  expect((await screen.findByAltText('Your photo')).getAttribute('src')).toBe('t')
})
it('fingerprints the original file and sends the shrunk photo', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  render(); await pick(); await screen.findByLabelText('Title')
  expect(fingerprintFile.mock.calls[0][0].name).toBe('IMG_1.jpg'); expect(shrinkToJpeg.mock.calls[0][0].name).toBe('IMG_1.jpg')
  const fd = api.postForm.mock.calls[0][1]; expect(fd.get('fingerprint')).toBe('f'.repeat(64)); expect(fd.get('photo')).toBeInstanceOf(Blob)
})
it('posts the record ID with the edited fields', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l1' } })
  render(); await pick()
  fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Teak study table' } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByText('Listing page')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith('/api/listings', { analysisId: 'a1', ...ANSWER, title: 'Teak study table', cleanBackground: false })
})
it('shows the limit message', async () => {
  api.get.mockResolvedValueOnce(lists)
  api.postForm.mockResolvedValueOnce({ ok: false, status: 429, data: { error: "You've reached today's limit for new photos." } })
  render(); await pick()
  expect(await screen.findByText("You've reached today's limit for new photos.")).toBeTruthy(); expect(screen.queryByLabelText('Title')).toBeNull()
})
it('shows the fill-in-by-hand message when the AI failed', async () => {
  api.get.mockResolvedValueOnce(lists)
  api.postForm.mockResolvedValueOnce({ ok: true, status: 200, data: { ...readOk.data, provider: null,
    fields: { title: '', description: '', category: '', condition: '', price: null },
    blankFields: ['title', 'description', 'category', 'condition', 'price'],
    message: "We couldn't read this photo. Please fill in the details yourself." } })
  render(); await pick()
  expect(await screen.findByText("We couldn't read this photo. Please fill in the details yourself.")).toBeTruthy()
  expect(screen.getByLabelText('Title').value).toBe('')
})
it("explains when the browser can't open the photo", async () => {
  api.get.mockResolvedValueOnce(lists); shrinkToJpeg.mockRejectedValueOnce(new UnreadablePhotoError())
  render(); await pick()
  expect(await screen.findByText("Your browser can't open this photo. Please choose a JPEG or PNG photo.")).toBeTruthy()
})
it('disables Post while posting', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk); api.post.mockReturnValueOnce(new Promise(() => {}))
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Post listing' }))
  await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Post listing' }).disabled).toBe(true))
})
it('shows a list error and lets the seller try again', async () => {
  api.get.mockResolvedValueOnce({ ok: false, status: 0, data: null }).mockResolvedValueOnce(lists)
  render()
  expect(await screen.findByText(/Can't reach the server/)).toBeTruthy()
  expect(screen.getByLabelText('Choose a photo').disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByLabelText('Choose a photo').disabled).toBe(false))
})

const cleanOk = { ok: true, status: 200, data: { cleanPhoto: { thumbUrl: 'ct', fullUrl: 'cf' } } }
it('removes the background on request and shows the cleaned photo', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  let finish; api.post.mockReturnValueOnce(new Promise((r) => { finish = r }))
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  expect(await screen.findByText('Removing background…')).toBeTruthy()
  expect(api.post).toHaveBeenCalledWith('/api/photos/a1/clean', {})
  finish(cleanOk)
  await waitFor(() => expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('ct'))
  expect(screen.getByRole('button', { name: 'Use original photo' })).toBeTruthy()
})
it('switches back without calling the server, and back again without a second call', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk); api.post.mockResolvedValueOnce(cleanOk)
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Use original photo' }))
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t')
  fireEvent.click(screen.getByRole('button', { name: 'Remove background' }))
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('ct'); expect(api.post).toHaveBeenCalledTimes(1)
})
it('posts the cleaned photo only while it is showing', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  api.post.mockResolvedValueOnce(cleanOk).mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l1' } })
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  await screen.findByRole('button', { name: 'Use original photo' })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await screen.findByText('Listing page')
  expect(api.post).toHaveBeenLastCalledWith('/api/listings', expect.objectContaining({ analysisId: 'a1', cleanBackground: true }))
})
it('posts the original after switching back', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  api.post.mockResolvedValueOnce(cleanOk).mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l1' } })
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Use original photo' }))
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await screen.findByText('Listing page')
  expect(api.post).toHaveBeenLastCalledWith('/api/listings', expect.objectContaining({ cleanBackground: false }))
})
it('shows the used-up message and keeps the original', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  api.post.mockResolvedValueOnce({ ok: false, status: 429, data: { error: 'Background removal is used up for today. You can still post with the original photo.' } })
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  expect(await screen.findByText('Background removal is used up for today. You can still post with the original photo.')).toBeTruthy()
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t')
})
it('goes back to the original if the cleaned picture fails to load', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk); api.post.mockResolvedValueOnce(cleanOk)
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  await waitFor(() => expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('ct'))
  fireEvent.error(screen.getByAltText('Your photo'))
  expect(await screen.findByText("Couldn't remove the background for this photo.")).toBeTruthy()
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t')
})
it('ignores a late clean reply after a new photo is picked', async () => {
  const readSecond = { ok: true, status: 200, data: { ...readOk.data, analysisId: 'a2', photo: { thumbUrl: 't2', fullUrl: 'f2' } } }
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk).mockResolvedValueOnce(readSecond)
  let finish; api.post.mockReturnValueOnce(new Promise((r) => { finish = r }))
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  await screen.findByText('Removing background…')
  await pick()
  await waitFor(() => expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t2'))
  finish(cleanOk)
  await new Promise((r) => setTimeout(r, 0))
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t2')
  expect(screen.getByRole('button', { name: 'Remove background' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Use original photo' })).toBeNull()
  api.post.mockResolvedValueOnce({ ok: true, status: 201, data: { id: 'l2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  await screen.findByText('Listing page')
  expect(api.post).toHaveBeenLastCalledWith('/api/listings', expect.objectContaining({ analysisId: 'a2', cleanBackground: false }))
})
it('keeps Post listing disabled while a clean request is pending', async () => {
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  let finish; api.post.mockReturnValueOnce(new Promise((r) => { finish = r }))
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  await screen.findByText('Removing background…')
  expect(screen.getByRole('button', { name: 'Post listing' }).disabled).toBe(true)
  finish(cleanOk)
  await screen.findByRole('button', { name: 'Use original photo' })
  expect(screen.getByRole('button', { name: 'Post listing' }).disabled).toBe(false)
})
it('after a 409 on Post with the cleaned photo, shows the original and lets the seller clean again', async () => {
  const message = 'Please remove the background again.'
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  api.post.mockResolvedValueOnce(cleanOk).mockResolvedValueOnce({ ok: false, status: 409, data: { error: message } }).mockResolvedValueOnce(cleanOk)
  render(); await pick(); fireEvent.click(await screen.findByRole('button', { name: 'Remove background' }))
  await screen.findByRole('button', { name: 'Use original photo' })
  fireEvent.click(screen.getByRole('button', { name: 'Post listing' }))
  expect(await screen.findByText(message)).toBeTruthy()
  expect(screen.getByAltText('Your photo').getAttribute('src')).toBe('t')
  fireEvent.click(screen.getByRole('button', { name: 'Remove background' }))
  await waitFor(() => expect(api.post.mock.calls.filter((c) => c[0] === '/api/photos/a1/clean')).toHaveLength(2))
})
afterEach(() => { vi.unstubAllGlobals() })
it('reads a sample photo for people with no photo at hand', async () => {
  const fetchSpy = vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), blob: async () => new Blob(['sample'], { type: 'image/jpeg' }) }))
  vi.stubGlobal('fetch', fetchSpy)
  api.get.mockResolvedValueOnce(lists); api.postForm.mockResolvedValueOnce(readOk)
  render()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Use a sample photo' }).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: 'Use a sample photo' }))
  expect((await screen.findByLabelText('Title')).value).toBe('Wooden study table')
  expect(fetchSpy).toHaveBeenCalledWith('/samples/canon-camera.jpg')
  expect(fingerprintFile.mock.calls[0][0].name).toBe('canon-camera.jpg'); expect(api.postForm.mock.calls[0][1].get('mode')).toBe('one')
  expect(screen.queryByRole('button', { name: 'Use a sample photo' })).toBeNull()
})
it('says so when the sample photo cannot be loaded, or comes back as a web page', async () => {
  for (const reply of [
    { ok: false, status: 404, headers: new Headers({ 'content-type': 'text/html' }), blob: async () => new Blob([]) },
    { ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }), blob: async () => new Blob(['<html>']) },
  ]) {
    vi.stubGlobal('fetch', vi.fn(async () => reply))
    api.get.mockResolvedValueOnce(lists)
    const view = render()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use a sample photo' }).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Use a sample photo' }))
    expect(await screen.findByText("The sample photo couldn't be loaded. Please try again.")).toBeTruthy()
    expect(api.postForm).not.toHaveBeenCalled()
    view.unmount()
  }
})
