import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'
import { formatPrice } from '../formatPrice.js'

function labelFor(price, bands) {
  const n = Number(price)
  if (n <= bands.goodAtMost) return 'Good price'
  if (n >= bands.aboveAtLeast) return 'Above usual'
  return 'Fair price'
}

export default function PriceHint({ analysisId, item, title, category, price }) {
  const [check, setCheck] = useState(null)
  const latest = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    const timer = setTimeout(async () => {
      const params = { analysisId }
      if (item !== undefined) params.item = item
      params.title = title
      params.category = category
      const request = ++latest.current
      const reply = await api.get('/api/listings/price-check?' + new URLSearchParams(params))
      if (!mounted.current || request !== latest.current) return
      setCheck(reply && reply.ok ? reply.data : null)
    }, 600)
    return () => clearTimeout(timer)
  }, [analysisId, item, title, category])

  if (!check) return null
  const { similar, estimate, bands } = check
  const showLabel = bands && /^\d+$/.test(price)
  if (!similar && estimate == null && !showLabel) return null

  let line = null
  if (similar) {
    const range = similar.low === similar.high ? formatPrice(similar.low) : formatPrice(similar.low) + '–' + formatPrice(similar.high)
    line = <p>Similar items here: {range} ({similar.count} listings).</p>
  } else if (estimate != null) {
    line = <p>Our AI's estimate: {formatPrice(estimate)}.</p>
  }

  return (
    <div className="price-hint">
      {line}
      {showLabel && <p className="price-hint-verdict">Buyers will see: {labelFor(price, bands)}</p>}
    </div>
  )
}
