import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorMessage } from '../api.js'
import { useSession } from '../SessionContext.jsx'

const SCRIPT = 'https://accounts.google.com/gsi/client'
const LOAD_FAILED = "Google sign-in couldn't load. Please try again later."
let loading = null
const initialized = new WeakSet()
let onCredential = null

export function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SCRIPT
      script.async = true
      script.onload = () => resolve(window.google)
      script.onerror = () => {
        loading = null
        script.remove()
        reject(new Error('Google sign-in script did not load'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

export default function GoogleButton({ clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID, loadGoogle = loadGoogleScript }) {
  const id = (clientId ?? '').trim()
  const box = useRef(null)
  const busy = useRef(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const { signIn } = useSession()
  const navigate = useNavigate()
  const latest = useRef({ signIn, navigate })
  latest.current = { signIn, navigate }

  useEffect(() => {
    if (!id) return undefined
    let mounted = true

    async function handle({ credential }) {
      if (busy.current) return
      busy.current = true
      setSending(true)
      setError('')
      const result = await api.post('/api/auth/google', { credential, isAdult: true })
      busy.current = false
      if (!mounted) return
      if (result.ok) {
        latest.current.signIn(result.data)
        latest.current.navigate('/sell')
      } else {
        setSending(false)
        setError(errorMessage(result))
      }
    }

    loadGoogle()
      .then((google) => {
        if (!mounted || !box.current) return
        const accounts = google.accounts.id
        if (!initialized.has(accounts)) {
          accounts.initialize({ client_id: id, use_fedcm_for_button: true, callback: (response) => onCredential?.(response) })
          initialized.add(accounts)
        }
        onCredential = handle
        const width = Math.min(400, Math.max(200, Math.floor(box.current.offsetWidth)))
        accounts.renderButton(box.current, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width })
      })
      .catch(() => {
        if (mounted) setError(LOAD_FAILED)
      })

    return () => {
      mounted = false
      if (onCredential === handle) onCredential = null
    }
  }, [id, loadGoogle])

  if (!id) return null
  return (
    <>
      <p className="auth-or">or</p>
      <div className="google-signin">
        <div className="google-signin-button" ref={box} />
        <p className="demo-age"><small>By continuing with Google, you confirm you're 18 or older.</small></p>
        {sending && <p role="status">Signing you in…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </>
  )
}
