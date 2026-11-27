import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { useSession } from '../SessionContext.jsx'
import { api } from '../api.js'

export function connectChat(token) {
  return io(import.meta.env.VITE_API_URL, { auth: { token } })
}

const defaultChat = { unreadCount: 0, setUnreadCount() {}, subscribe() { return () => {} } }
const ChatContext = createContext(defaultChat)

export function ChatProvider({ children, connect = connectChat }) {
  const { session, signOut } = useSession()
  const token = session ? session.token : null
  const [unreadCount, setUnreadCount] = useState(0)
  const subscribers = useRef(new Set())
  const signOutRef = useRef(signOut)
  signOutRef.current = signOut

  const subscribe = useCallback((handler) => {
    subscribers.current.add(handler)
    return () => { subscribers.current.delete(handler) }
  }, [])

  useEffect(() => {
    if (!token) return undefined
    let active = true
    let connects = 0
    const notify = (event) => {
      for (const handler of [...subscribers.current]) handler(event)
    }
    const socket = connect(token)
    socket.on('connect', async () => {
      connects += 1
      if (connects > 1) notify({ type: 'reconnect' })
      const res = await api.get('/api/conversations/unread')
      if (active && res.ok) setUnreadCount(res.data.count)
    })
    socket.on('connect_error', (err) => {
      if (active && err.message === 'unauthorized') signOutRef.current()
    })
    socket.on('unread', ({ count }) => {
      if (active) setUnreadCount(count)
    })
    socket.on('message:new', ({ conversationId, message }) => {
      if (active) notify({ type: 'message', conversationId, message })
    })
    return () => {
      active = false
      socket.disconnect()
      setUnreadCount(0)
    }
  }, [token, connect])

  const value = useMemo(() => ({ unreadCount, setUnreadCount, subscribe }), [unreadCount, subscribe])
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

export function useChat() {
  return useContext(ChatContext)
}
