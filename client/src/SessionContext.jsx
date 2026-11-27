import { createContext, useContext, useEffect, useState } from 'react'
import { SESSION_KEY, loadSession, saveSession, clearSession } from './session.js'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [session, setSession] = useState(loadSession())

  useEffect(() => {
    function onStorage(event) {
      if (event.key === SESSION_KEY || event.key === null) setSession(loadSession())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  function signIn(newSession) {
    saveSession(newSession)
    setSession(newSession)
  }

  function signOut() {
    clearSession()
    setSession(null)
  }

  return <SessionContext.Provider value={{ session, signIn, signOut }}>{children}</SessionContext.Provider>
}

export function useSession() {
  return useContext(SessionContext)
}
