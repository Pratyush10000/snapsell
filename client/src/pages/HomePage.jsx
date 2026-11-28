import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { api, errorMessage } from '../api.js'
import { formatPrice } from '../formatPrice.js'
import ListingCard from '../components/ListingCard.jsx'
import TryDemoButton from '../components/TryDemoButton.jsx'
import { useSession } from '../SessionContext.jsx'

function understoodLine(understood) {
  const parts = [understood.words.length > 0 ? `Results for "${understood.words.join(' ')}"` : 'All listings']
  if (understood.maxPrice !== null) parts.push(`up to ${formatPrice(understood.maxPrice)}`)
  if (understood.cheapestFirst) parts.push('cheapest first')
  return parts.join(' · ')
}

export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const loggedIn = Boolean(useSession()?.session)
  const q = (searchParams.get('q') ?? '').trim()
  const [text, setText] = useState(q)
  const [listings, setListings] = useState([])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [understood, setUnderstood] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(true)
  const busy = useRef(false)
  const search = useRef(0)

  async function loadPage(n) {
    if (busy.current) return
    busy.current = true
    const mine = search.current
    setLoading(true)
    const url = q ? `/api/listings?q=${encodeURIComponent(q)}&page=${n}` : '/api/listings?page=' + n
    const result = await api.get(url)
    if (!mounted.current || mine !== search.current) return
    busy.current = false
    if (result.ok) {
      setListings((old) => {
        if (n === 1) return result.data.listings
        const shown = new Set(old.map((listing) => listing.id))
        return [...old, ...result.data.listings.filter((listing) => !shown.has(listing.id))]
      })
      setPage(n)
      setHasMore(result.data.hasMore)
      setUnderstood(result.data.understood ?? null)
      setError('')
    } else {
      setError(errorMessage(result))
    }
    setLoading(false)
  }

  useEffect(() => {
    mounted.current = true
    search.current += 1
    busy.current = false
    setText(q)
    setListings([])
    setPage(0)
    setHasMore(false)
    setUnderstood(null)
    setError('')
    loadPage(1)
    return () => { mounted.current = false }
  }, [q])

  function submit(event) {
    event.preventDefault()
    const wanted = text.trim()
    setSearchParams(wanted ? { q: wanted } : {})
  }

  return (
    <section>
      <h1>SnapSell</h1>
      {!loggedIn && (
        <div className="demo-box">
          <TryDemoButton />
          <p>No sign-up needed. A guest account is made for you.</p>
        </div>
      )}
      <form role="search" className="search-form" onSubmit={submit}>
        <label htmlFor="home-search">Search</label>
        <input id="home-search" type="search" value={text} onChange={(event) => setText(event.target.value)}
          placeholder="Try: cheap study table, chair under 1000" />
        <button type="submit">Search</button>
      </form>
      {q && page > 0 && (
        <div className="search-summary">
          {understood && <p>{understoodLine(understood)}</p>}
          <button type="button" onClick={() => setSearchParams({})}>Show all listings</button>
        </div>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          {!loading && <button onClick={() => loadPage(page + 1)}>Try again</button>}
        </div>
      )}
      {page > 0 && listings.length === 0 && <p>{q ? `No listings match "${q}".` : 'No listings yet.'}</p>}
      <ul className="listing-grid">
        {listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
      </ul>
      {loading && <p>Loading…</p>}
      {hasMore && !loading && !error && <button onClick={() => loadPage(page + 1)}>Load more</button>}
    </section>
  )
}
