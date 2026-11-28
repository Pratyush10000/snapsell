import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api.js'
import ListingFields from './ListingFields.jsx'
import PriceHint from './PriceHint.jsx'

function ItemCard({ analysisId, photo, draft, lists }) {
  const { item, fields, closeUp } = draft
  const [form, setForm] = useState({
    title: fields.title,
    description: fields.description,
    category: fields.category,
    condition: fields.condition,
    price: fields.price === null ? '' : String(fields.price),
  })
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState('')
  const [posting, setPosting] = useState(false)
  const [useWholePhoto, setUseWholePhoto] = useState(false)
  const [listingId, setListingId] = useState(draft.listingId)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  function change(name, value) {
    setForm((old) => ({ ...old, [name]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setPosting(true)
    setError('')
    setFieldErrors({})
    const result = await api.post('/api/listings', {
      analysisId,
      item,
      title: form.title,
      description: form.description,
      category: form.category,
      condition: form.condition,
      price: form.price === '' ? null : Number(form.price),
      closeUp: Boolean(closeUp) && !useWholePhoto,
    })
    if (!mounted.current) return
    if (result.ok) {
      setListingId(result.data.id)
    } else {
      if (result.status === 400 && result.data?.fields) setFieldErrors(result.data.fields)
      setError(errorMessage(result))
    }
    setPosting(false)
  }

  const wholePhoto = useWholePhoto || !closeUp

  return (
    <fieldset className="item-card">
      <legend>Item {item + 1}</legend>
      <img src={wholePhoto ? photo.thumbUrl : closeUp.thumbUrl} alt={'Photo of item ' + (item + 1)} />
      {listingId ? (
        <div className="item-posted">
          <p role="status">Posted.</p>
          <Link to={'/listings/' + listingId} className="button">View listing</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          {closeUp ? (
            <label className="check">
              <input type="checkbox" checked={useWholePhoto} onChange={(e) => setUseWholePhoto(e.target.checked)} />
              Use the whole photo instead
            </label>
          ) : (
            <p className="photo-hint">This item uses the whole photo.</p>
          )}
          <ListingFields form={form} lists={lists} fieldErrors={fieldErrors} onChange={change} idSuffix={'-' + item} />
          <PriceHint analysisId={analysisId} item={item} title={form.title} category={form.category} price={form.price} />
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="button-primary" disabled={posting}>Post this item</button>
        </form>
      )}
    </fieldset>
  )
}

export default function ItemDrafts({ analysisId, photo, items, message, lists }) {
  if (message) return <p className="notice">{message}</p>
  return (
    <div className="drafts">
      <div className="drafts-head">
        <p>We found {items.length} {items.length === 1 ? 'item' : 'items'}.</p>
        <p>Check each one, then post the ones you want to sell.</p>
      </div>
      <div className="item-cards">
        {items.map((draft) => (
          <ItemCard key={draft.item} analysisId={analysisId} photo={photo} draft={draft} lists={lists} />
        ))}
      </div>
    </div>
  )
}
