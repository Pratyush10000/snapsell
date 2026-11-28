import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api.js'
import { useChat } from '../chat/ChatContext.jsx'

export default function MessagesPage() {
  const { subscribe } = useChat()
  const [conversations, setConversations] = useState(null)
  const [error, setError] = useState('')
  const latest = useRef(0)

  const load = useCallback(async (isAlive) => {
    const mine = ++latest.current
    const result = await api.get('/api/conversations')
    if (!isAlive() || mine !== latest.current) return
    if (result.ok) {
      setConversations(result.data.conversations)
      setError('')
    } else {
      setError(errorMessage(result))
    }
  }, [])

  useEffect(() => {
    let alive = true
    const isAlive = () => alive
    load(isAlive)
    const unsubscribe = subscribe((event) => {
      if (event.type === 'message' || event.type === 'reconnect') load(isAlive)
    })
    return () => { alive = false; unsubscribe() }
  }, [load, subscribe])

  return (
    <section>
      <div className="page-head"><h1>Messages</h1></div>
      {error && <p role="alert">{error}</p>}
      {!conversations && !error && <p className="loading">Loading…</p>}
      {conversations && conversations.length === 0 && <p className="empty">No messages yet.</p>}
      {conversations && conversations.length > 0 && (
        <ul className="chat-list">
          {conversations.map((c) => (
            <li key={c.id}>
              <Link to={'/messages/' + c.id} className="chat-row">
                <strong className="chat-row-title">{c.listing.title}</strong>
                {' '}<span className="visually-hidden">·</span>{' '}
                <span className="chat-row-with">with {c.otherName}</span>
                {' '}<span className="visually-hidden">·</span>{' '}
                <span className="chat-row-last">{c.lastMessageText}</span>
                {c.unread > 0 && <>{' '}<span className="visually-hidden">·</span>{' '}</>}
                {c.unread > 0 && <span className="chat-row-new">{c.unread} new</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
