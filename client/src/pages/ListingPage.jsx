import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router'
import { useSession } from '../SessionContext.jsx'
import { api, errorMessage } from '../api.js'
import { formatPrice } from '../formatPrice.js'
import PriceTag from '../components/PriceTag.jsx'

const TONES = { 'Good price': 'good', 'Fair price': 'fair', 'Above usual': 'high' }

function basisLine(check) {
  if (check.basis === 'ai') return "Compared with our AI's estimate: " + formatPrice(check.estimate) + '.'
  const range = check.low === check.high ? formatPrice(check.low) : formatPrice(check.low) + '–' + formatPrice(check.high)
  return 'Similar items here: ' + range + ' (' + check.count + ' listings).'
}

export default function ListingPage() {
  const { id } = useParams()
  const [listing, setListing] = useState(null)
  const [message, setMessage] = useState('Loading…')
  const { session } = useSession()
  const navigate = useNavigate()
  const [starting, setStarting] = useState(false)
  const [chatError, setChatError] = useState('')
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    let ignore = false
    setListing(null)
    setMessage('Loading…')
    api.get('/api/listings/' + id).then((result) => {
      if (ignore) return
      if (result.ok) setListing(result.data)
      else if (result.status === 404) setMessage("This listing isn't available.")
      else setMessage(errorMessage(result))
    })
    return () => { ignore = true }
  }, [id])

  async function startChat() {
    if (starting) return
    setStarting(true)
    setChatError('')
    const result = await api.post('/api/conversations', { listingId: listing.id })
    if (!alive.current) return
    setStarting(false)
    if (result.ok) navigate('/messages/' + result.data.id)
    else setChatError(errorMessage(result))
  }

  if (!listing) return message === 'Loading…' ? <p className="loading">{message}</p> : <p role="alert">{message}</p>
  const priceCheck = listing.priceCheck
  return (
    <article className="listing">
      <div className="listing-photo">
        {listing.photo ? <img src={listing.photo.fullUrl} alt={listing.title} /> : <p className="no-photo">No photo</p>}
      </div>
      <div className="listing-info">
        <h1>{listing.title}</h1>
        <div className="listing-price">
          <PriceTag price={listing.price} large />
          {priceCheck && <span className="price-tag" data-tone={TONES[priceCheck.label] ?? 'fair'}>{priceCheck.label}</span>}
        </div>
        {priceCheck && <p className="price-basis">{basisLine(priceCheck)}</p>}
        <dl className="listing-facts">
          <div><dt>Category</dt><dd>{listing.category}</dd></div>
          <div><dt>Condition</dt><dd>{listing.condition}</dd></div>
        </dl>
        <p className="listing-description">{listing.description}</p>
        <p className="listing-seller">Sold by {listing.sellerName}</p>
        {!session && <Link to="/login" className="button button-primary">Log in to chat with the seller</Link>}
        {session && session.user.id !== listing.sellerId && (
          <button type="button" className="button-primary" onClick={startChat} disabled={starting}>Chat with seller</button>
        )}
        {chatError && <p role="alert">{chatError}</p>}
      </div>
    </article>
  )
}
