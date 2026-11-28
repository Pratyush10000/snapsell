import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../api.js'
import { fingerprintFile } from '../photo/fingerprint.js'
import { shrinkToJpeg, UnreadablePhotoError } from '../photo/shrink.js'
import { loadSamplePhoto, SamplePhotoError } from '../photo/samplePhoto.js'
import ListingFields from '../sell/ListingFields.jsx'
import PriceHint from '../sell/PriceHint.jsx'
import ItemDrafts from '../sell/ItemDrafts.jsx'
import { CameraIcon } from '../components/Icons.jsx'

export default function SellPage() {
  const [lists, setLists] = useState(null)
  const [listsError, setListsError] = useState('')
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState('')
  const [analysisId, setAnalysisId] = useState(null)
  const [photo, setPhoto] = useState(null)
  const [mode, setMode] = useState('one')
  const [drafts, setDrafts] = useState(null)
  const [cleanPhoto, setCleanPhoto] = useState(null)
  const [showingClean, setShowingClean] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [cleanError, setCleanError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ title: '', description: '', category: '', condition: '', price: '' })
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const navigate = useNavigate()
  const mounted = useRef(true)
  const currentId = useRef(null)

  function loadLists() {
    setListsError('')
    api.get('/api/lists').then((result) => {
      if (!mounted.current) return
      if (result.ok) setLists(result.data)
      else setListsError(errorMessage(result))
    })
  }

  useEffect(() => {
    mounted.current = true
    loadLists()
    return () => { mounted.current = false }
  }, [])

  function change(name, value) {
    setForm((old) => ({ ...old, [name]: value }))
  }

  function clearPage() {
    setReadError('')
    setNotice('')
    currentId.current = null
    setAnalysisId(null)
    setPhoto(null)
    setDrafts(null)
    setCleanPhoto(null)
    setShowingClean(false)
    setCleaning(false)
    setCleanError('')
    setPostError('')
    setFieldErrors({})
  }

  function handleMode(event) {
    setMode(event.target.value)
    clearPage()
  }

  function handleFile(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    readPhoto(async () => file)
  }

  function handleSample() {
    readPhoto(() => loadSamplePhoto(mode))
  }

  async function readPhoto(getFile) {
    setReading(true)
    clearPage()
    try {
      const file = await getFile()
      const fingerprint = await fingerprintFile(file)
      const photo = await shrinkToJpeg(file)
      const formData = new FormData()
      formData.append('fingerprint', fingerprint)
      formData.append('photo', photo, 'photo.jpg')
      formData.append('mode', mode)
      const result = await api.postForm('/api/photos/read', formData)
      if (!mounted.current) return
      if (result.ok && result.data.mode === 'many') {
        currentId.current = result.data.analysisId
        setAnalysisId(result.data.analysisId)
        setPhoto(result.data.photo)
        setDrafts(result.data)
      } else if (result.ok) {
        const { fields } = result.data
        setForm({
          title: fields.title,
          description: fields.description,
          category: fields.category,
          condition: fields.condition,
          price: fields.price === null ? '' : String(fields.price),
        })
        setNotice(result.data.message || '')
        currentId.current = result.data.analysisId
        setAnalysisId(result.data.analysisId)
        setPhoto(result.data.photo)
      } else {
        setReadError(errorMessage(result))
      }
    } catch (error) {
      if (!mounted.current) return
      if (error instanceof SamplePhotoError) {
        setReadError("The sample photo couldn't be loaded. Please try again.")
      } else if (error instanceof UnreadablePhotoError) {
        setReadError("Your browser can't open this photo. Please choose a JPEG or PNG photo.")
      } else {
        setReadError('Something went wrong. Please try again.')
      }
    }
    setReading(false)
  }

  async function handleRemoveBackground() {
    setCleanError('')
    if (cleanPhoto) {
      setShowingClean(true)
      return
    }
    const requestedId = analysisId
    setCleaning(true)
    const result = await api.post('/api/photos/' + requestedId + '/clean', {})
    if (!mounted.current || currentId.current !== requestedId) return
    if (result.ok) {
      setCleanPhoto(result.data.cleanPhoto)
      setShowingClean(true)
    } else {
      setCleanError(errorMessage(result))
    }
    setCleaning(false)
  }

  function handleImageError() {
    if (!showingClean) return
    setShowingClean(false)
    setCleanError("Couldn't remove the background for this photo.")
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setPosting(true)
    setPostError('')
    setFieldErrors({})
    const result = await api.post('/api/listings', {
      analysisId,
      title: form.title,
      description: form.description,
      category: form.category,
      condition: form.condition,
      price: form.price === '' ? null : Number(form.price),
      cleanBackground: showingClean,
    })
    if (!mounted.current) return
    if (result.ok) {
      navigate('/listings/' + result.data.id)
      return
    }
    if (result.status === 409 && showingClean) {
      setCleanPhoto(null)
      setShowingClean(false)
    }
    if (result.status === 400 && result.data?.fields) setFieldErrors(result.data.fields)
    setPostError(errorMessage(result))
    setPosting(false)
  }

  return (
    <section>
      <div className="page-head">
        <h1>Sell something</h1>
        <p>Photos are read by Google's or Groq's AI. Don't upload photos of people or documents.</p>
      </div>
      <fieldset className="mode-switch">
        <legend>What's in your photo?</legend>
        <div className="mode-options">
          <label>
            <input type="radio" name="mode" value="one" checked={mode === 'one'} onChange={handleMode} disabled={reading} />
            <span>One item</span>
          </label>
          <label>
            <input type="radio" name="mode" value="many" checked={mode === 'many'} onChange={handleMode} disabled={reading} />
            <span>Several items (a shelf or a room)</span>
          </label>
        </div>
      </fieldset>
      <div className={photo ? 'photo-pick photo-pick-small' : 'photo-pick'}>
        <input id="photo" className="photo-input" type="file" accept="image/*" disabled={reading || !lists} onChange={handleFile} />
        <label htmlFor="photo" className="photo-drop"><CameraIcon />Choose a photo</label>
      </div>
      {!photo && (
        <>
          <p className="photo-hint">A clear, bright photo of the whole item works best.</p>
          <p className="photo-sample">
            No photo at hand?
            <button type="button" onClick={handleSample} disabled={reading || !lists}>Use a sample photo</button>
          </p>
        </>
      )}
      <div className="sell-status">
        {listsError && (
          <p role="alert">{listsError} <button type="button" onClick={loadLists}>Try again</button></p>
        )}
        {reading && <p className="working">{mode === 'many' ? 'Finding the items in your photo…' : 'Reading your photo…'}</p>}
        {readError && <p role="alert">{readError}</p>}
      </div>
      <div className={drafts ? 'sell-work sell-work-many' : 'sell-work'}>
        {photo && (
          <div className="sell-photo">
            <img src={showingClean ? cleanPhoto.thumbUrl : photo.thumbUrl} alt="Your photo" onError={handleImageError} />
            <div className="sell-photo-actions">
              {analysisId && !drafts && !showingClean && (
                <button type="button" onClick={handleRemoveBackground} disabled={cleaning || posting}>Remove background</button>
              )}
              {showingClean && (
                <button type="button" onClick={() => setShowingClean(false)}>Use original photo</button>
              )}
            </div>
            {cleaning && <p className="working">Removing background…</p>}
            {cleanError && <p role="alert">{cleanError}</p>}
          </div>
        )}
        {drafts && lists && (
          <ItemDrafts key={analysisId} analysisId={analysisId} photo={photo} items={drafts.items} message={drafts.message} lists={lists} />
        )}
        {analysisId && lists && !drafts && (
          <form className="sell-form" onSubmit={handleSubmit}>
            {notice
              ? <p className="notice">{notice}</p>
              : <p className="ai-note">AI filled in what it could from your photo. Check each field before you post.</p>}
            <ListingFields form={form} lists={lists} fieldErrors={fieldErrors} onChange={change} />
            <PriceHint analysisId={analysisId} title={form.title} category={form.category} price={form.price} />
            {postError && <p role="alert">{postError}</p>}
            <button type="submit" className="button-primary" disabled={posting || cleaning}>Post listing</button>
          </form>
        )}
      </div>
    </section>
  )
}
