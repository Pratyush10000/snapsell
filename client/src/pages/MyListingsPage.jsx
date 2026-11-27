import { useState, useEffect } from 'react'
import { api, errorMessage } from '../api.js'
import ListingCard from '../components/ListingCard.jsx'

export default function MyListingsPage() {
  const [listings, setListings] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let ignore = false
    api.get('/api/listings/mine').then((result) => {
      if (ignore) return
      if (result.ok) setListings(result.data.listings)
      else setError(errorMessage(result))
    })
    return () => { ignore = true }
  }, [])

  async function remove(id) {
    if (!window.confirm('Delete this listing? Its photo will be removed.')) return
    const result = await api.del('/api/listings/' + id)
    if (result.ok) {
      setError('')
      setListings((old) => old.filter((listing) => listing.id !== id))
    } else {
      setError(errorMessage(result))
    }
  }

  return (
    <section>
      <h1>My listings</h1>
      {error && <p role="alert">{error}</p>}
      {!listings && !error && <p>Loading…</p>}
      {listings && listings.length === 0 && <p>No listings yet.</p>}
      {listings && (
        <ul className="listing-grid">
          {listings.map((listing) => (
            <ListingCard key={listing.id} listing={listing}>
              <button onClick={() => remove(listing.id)}>Delete</button>
            </ListingCard>
          ))}
        </ul>
      )}
    </section>
  )
}
