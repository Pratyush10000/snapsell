import { Link } from 'react-router'
import PriceTag from './PriceTag.jsx'

export default function ListingCard({ listing, children }) {
  return (
    <li className="listing-card">
      <Link to={`/listings/${listing.id}`} className="listing-card-link">
        {listing.photo
          ? <img className="listing-card-photo" src={listing.photo.thumbUrl} alt={listing.title} />
          : <span className="listing-card-photo no-photo">No photo</span>}
        <h2 className="listing-card-title">{listing.title}</h2>
      </Link>
      <p className="listing-card-price"><PriceTag price={listing.price} /></p>
      <p className="listing-card-category">{listing.category}</p>
      {children}
    </li>
  )
}
