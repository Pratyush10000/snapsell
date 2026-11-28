import { Link } from 'react-router'

export default function NotFoundPage() {
  return (
    <section className="not-found">
      <p className="not-found-title">This page doesn't exist.</p>
      <Link to="/" className="button button-primary">Go to Home</Link>
    </section>
  )
}
