import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../api.js'
import { useSession } from '../SessionContext.jsx'
import TryDemoButton from '../components/TryDemoButton.jsx'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const { session, signIn } = useSession()
  const navigate = useNavigate()

  async function handleSubmit(event) {
    event.preventDefault()
    setSending(true)
    setError('')
    const result = await api.post('/api/auth/login', { email, password })
    if (result.ok) {
      signIn(result.data)
      navigate('/sell')
    } else {
      setError(errorMessage(result))
      setSending(false)
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <h1>Log in</h1>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={sending}>Log in</button>
      </form>
      {!session && (
        <div className="demo-box">
          <p>Just looking?</p>
          <TryDemoButton />
        </div>
      )}
    </>
  )
}
