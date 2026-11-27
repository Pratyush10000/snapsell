import { Link } from 'react-router'
import { formatPrice } from '../formatPrice.js'

export default function ListingCard({ listing, children }) {
  return (
    <li className="listing-card">
      <Link to={`/listings/${listing.id}`}>
        {listing.photo ? <img src={listing.photo.thumbUrl} alt={listing.title} /> : <p>No photo</p>}
        <h2>{listing.title}</h2>
      </Link>
      <p>{formatPrice(listing.price)}</p>
      <p>{listing.category}</p>
      {children}
    </li>
  )
}
