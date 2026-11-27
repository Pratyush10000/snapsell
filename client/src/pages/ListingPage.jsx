import { useState, useEffect } from 'react'
import { useParams } from 'react-router'
import { api, errorMessage } from '../api.js'
import { formatPrice } from '../formatPrice.js'

export default function ListingPage() {
  const { id } = useParams()
  const [listing, setListing] = useState(null)
  const [message, setMessage] = useState('Loading…')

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

  if (!listing) return <p>{message}</p>
  return (
    <article>
      {listing.photo ? <img src={listing.photo.fullUrl} alt={listing.title} /> : <p>No photo</p>}
      <h1>{listing.title}</h1>
      <p>{formatPrice(listing.price)}</p>
      <p>{listing.category}</p>
      <p>{listing.condition}</p>
      <p>{listing.description}</p>
      <p>Sold by {listing.sellerName}</p>
    </article>
  )
}
