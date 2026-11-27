import { createContext, useContext, useState } from 'react'
import { loadSession, saveSession, clearSession } from './session.js'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [session, setSession] = useState(loadSession())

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
