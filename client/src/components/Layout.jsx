import { Link } from 'react-router'

export default function Layout({ children }) {
  return (
    <>
      <nav className="nav">
        <Link to="/">Home</Link>
        <Link to="/sell">Sell</Link>
        <Link to="/mine">My listings</Link>
        <Link to="/login">Log in / Sign up</Link>
      </nav>
      <main className="page">{children}</main>
      <footer className="footer">
        This product includes GeoLite2 Data created by MaxMind, available from{' '}
        <a href="https://www.maxmind.com/">https://www.maxmind.com/</a>.
      </footer>
    </>
  )
}
