import { useState, useEffect, useRef } from 'react'
import { api, errorMessage } from '../api.js'
import ListingCard from '../components/ListingCard.jsx'

export default function HomePage() {
  const [listings, setListings] = useState([])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(true)
  const busy = useRef(false)

  async function loadPage(n) {
    if (busy.current) return
    busy.current = true
    setLoading(true)
    const result = await api.get('/api/listings?page=' + n)
    busy.current = false
    if (!mounted.current) return
    if (result.ok) {
      setListings((old) => {
        if (n === 1) return result.data.listings
        const shown = new Set(old.map((listing) => listing.id))
        return [...old, ...result.data.listings.filter((listing) => !shown.has(listing.id))]
      })
      setPage(n)
      setHasMore(result.data.hasMore)
      setError('')
    } else {
      setError(errorMessage(result))
    }
    setLoading(false)
  }

  useEffect(() => {
    mounted.current = true
    loadPage(1)
    return () => { mounted.current = false }
  }, [])

  return (
    <section>
      <h1>SnapSell</h1>
      {error && (
        <div role="alert">
          <p>{error}</p>
          {!loading && <button onClick={() => loadPage(page + 1)}>Try again</button>}
        </div>
      )}
      {page > 0 && listings.length === 0 && <p>No listings yet.</p>}
      <ul className="listing-grid">
        {listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
      </ul>
      {loading && <p>Loading…</p>}
      {hasMore && !loading && !error && <button onClick={() => loadPage(page + 1)}>Load more</button>}
    </section>
  )
}
