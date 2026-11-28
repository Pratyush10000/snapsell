import { formatPrice } from '../formatPrice.js'

export default function PriceTag({ price, large = false }) {
  return (
    <span className={large ? 'tag tag-large' : 'tag'}>
      <span>{formatPrice(price)}</span>
    </span>
  )
}
