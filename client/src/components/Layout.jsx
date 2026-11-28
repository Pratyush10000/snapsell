import { Link, NavLink, useNavigate } from 'react-router'
import { useSession } from '../SessionContext.jsx'
import { useChat } from '../chat/ChatContext.jsx'
import { BrandMark } from './Icons.jsx'

export default function Layout({ children }) {
  const { session, signOut } = useSession()
  const { unreadCount } = useChat()
  const navigate = useNavigate()

  function handleLogout() {
    signOut()
    navigate('/')
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand"><BrandMark />SnapSell</Link>
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/mine">My listings</NavLink>
            {session && (
              <NavLink to="/messages">
                Messages
                {unreadCount > 0 && ' '}
                {unreadCount > 0 && (
                  <span className="count-badge">
                    <span className="visually-hidden">(</span>{unreadCount}<span className="visually-hidden">)</span>
                  </span>
                )}
              </NavLink>
            )}
          </nav>
          <div className="site-account">
            {session ? (
              <>
                <span className="who">{session.user.name}</span>
                <button type="button" className="link-button" onClick={handleLogout}>Log out</button>
              </>
            ) : (
              <>
                <Link to="/login">Log in</Link>
                <Link to="/signup">Sign up</Link>
              </>
            )}
          </div>
          <Link to="/sell" className="button button-primary site-sell">Sell</Link>
        </div>
      </header>
      {session?.user?.guest && (
        <div className="guest-banner">
          <div className="guest-banner-inner">
            <span>You're using a guest account. Everything you add is removed after 24 hours.</span>{' '}
            <Link to="/signup">Sign up</Link>
            <p>To try chat, message any listing from SnapSell Samples: its demo seller replies automatically. Guest listings aren't moved to a new account.</p>
          </div>
        </div>
      )}
      <main className="page">{children}</main>
      <footer className="footer">
        <div className="footer-inner">
          This product includes GeoLite2 Data created by MaxMind, available from{' '}
          <a href="https://www.maxmind.com/">https://www.maxmind.com/</a>.
        </div>
      </footer>
    </>
  )
}
