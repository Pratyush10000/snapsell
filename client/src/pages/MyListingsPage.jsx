import { useState, useEffect } from 'react'
import { api, errorMessage } from '../api.js'
import ListingCard from '../components/ListingCard.jsx'

export default function MyListingsPage() {
  const [listings, setListings] = useState(null)
  const [error, setError] = useState('')
  const [deletingId, setDeletingId] = useState(null)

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
    if (deletingId) return
    if (!window.confirm('Delete this listing? Its photo is removed too, unless another of your listings uses it.')) return
    setDeletingId(id)
    const result = await api.del('/api/listings/' + id)
    setDeletingId(null)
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
              <button disabled={deletingId === listing.id} onClick={() => remove(listing.id)}>Delete</button>
            </ListingCard>
          ))}
        </ul>
      )}
    </section>
  )
}
