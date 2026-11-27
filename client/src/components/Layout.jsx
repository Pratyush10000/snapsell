import { Link, useNavigate } from 'react-router'
import { useSession } from '../SessionContext.jsx'
import { useChat } from '../chat/ChatContext.jsx'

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
      <nav className="nav">
        <Link to="/">Home</Link>
        <Link to="/sell">Sell</Link>
        <Link to="/mine">My listings</Link>
        {session ? (
          <>
            <Link to="/messages">{unreadCount > 0 ? `Messages (${unreadCount})` : 'Messages'}</Link>
            <span>{session.user.name}</span>
            <button type="button" onClick={handleLogout}>Log out</button>
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/signup">Sign up</Link>
          </>
        )}
      </nav>
      <main className="page">{children}</main>
      <footer className="footer">
        This product includes GeoLite2 Data created by MaxMind, available from{' '}
        <a href="https://www.maxmind.com/">https://www.maxmind.com/</a>.
      </footer>
    </>
  )
}
