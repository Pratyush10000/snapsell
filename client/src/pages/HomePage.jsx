import { useState, useEffect } from 'react'
import { api, errorMessage } from '../api.js'
import ListingCard from '../components/ListingCard.jsx'

export default function HomePage() {
  const [listings, setListings] = useState([])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState(1)

  useEffect(() => {
    let ignore = false
    setLoading(true)
    api.get(`/api/listings?page=${wanted}`).then((result) => {
      if (ignore) return
      setLoading(false)
      if (!result.ok) return setError(errorMessage(result))
      setError('')
      setListings((old) => [...old, ...result.data.listings])
      setPage(result.data.page)
      setHasMore(result.data.hasMore)
    })
    return () => { ignore = true }
  }, [wanted])

  return (
    <section>
      <h1>SnapSell</h1>
      {error && <p role="alert">{error}</p>}
      {page > 0 && listings.length === 0 && <p>No listings yet.</p>}
      <ul className="listing-grid">
        {listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
      </ul>
      {loading && <p>Loading…</p>}
      {hasMore && !loading && <button onClick={() => setWanted(page + 1)}>Load more</button>}
    </section>
  )
}
