import { Link } from 'react-router'

export default function NotFoundPage() {
  return (
    <section>
      <p>This page doesn't exist.</p>
      <Link to="/">Go to Home</Link>
    </section>
  )
}
