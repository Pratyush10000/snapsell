import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../api.js'
import { useSession } from '../SessionContext.jsx'

export default function TryDemoButton() {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const sessionApi = useSession()
  const navigate = useNavigate()

  async function start() {
    setSending(true)
    setError('')
    const result = await api.post('/api/auth/demo', {})
    if (result.ok) {
      sessionApi.signIn(result.data)
      navigate('/')
    } else {
      setError(errorMessage(result))
      setSending(false)
    }
  }

  return (
    <>
      <button type="button" className="button-primary" disabled={sending} onClick={start}>{sending ? 'Starting demo…' : 'Try demo'}</button>
      <p className="demo-age"><small>By tapping Try demo, you confirm you're 18 or older.</small></p>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
