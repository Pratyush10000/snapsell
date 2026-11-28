import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router'
import { useSession } from '../SessionContext.jsx'
import { api, errorMessage } from '../api.js'
import { formatPrice } from '../formatPrice.js'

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

  if (!listing) return <p>{message}</p>
  const priceCheck = listing.priceCheck
  return (
    <article>
      {listing.photo ? <img src={listing.photo.fullUrl} alt={listing.title} /> : <p>No photo</p>}
      <h1>{listing.title}</h1>
      <p>{formatPrice(listing.price)}{priceCheck && <> <span className="price-tag">{priceCheck.label}</span></>}</p>
      {priceCheck && <p>{basisLine(priceCheck)}</p>}
      <p>{listing.category}</p>
      <p>{listing.condition}</p>
      <p>{listing.description}</p>
      <p>Sold by {listing.sellerName}</p>
      {!session && <Link to="/login">Log in to chat with the seller</Link>}
      {session && session.user.id !== listing.sellerId && (
        <button type="button" onClick={startChat} disabled={starting}>Chat with seller</button>
      )}
      {chatError && <p role="alert">{chatError}</p>}
    </article>
  )
}
