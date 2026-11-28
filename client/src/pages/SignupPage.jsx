import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../api.js'
import { useSession } from '../SessionContext.jsx'
import GoogleButton from '../components/GoogleButton.jsx'

export default function SignupPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isAdult, setIsAdult] = useState(false)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const { signIn } = useSession()
  const navigate = useNavigate()

  async function handleSubmit(event) {
    event.preventDefault()
    setSending(true)
    setError('')
    const result = await api.post('/api/auth/signup', { name, email, password, isAdult })
    if (result.ok) {
      signIn(result.data)
      navigate('/sell')
    } else {
      setError(errorMessage(result))
      setSending(false)
    }
  }

  return (
    <div className="auth">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>Sign up</h1>
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <label htmlFor="isAdult" className="check">
          <input id="isAdult" type="checkbox" checked={isAdult} onChange={(e) => setIsAdult(e.target.checked)} />
          I'm 18 or older
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="button-primary" disabled={sending}>Sign up</button>
        <GoogleButton />
      </form>
    </div>
  )
}
