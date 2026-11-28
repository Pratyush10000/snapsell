import { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useParams } from 'react-router'
import { api, errorMessage } from '../api.js'
import { useChat } from '../chat/ChatContext.jsx'

const WARNING_TEXT = {
  pay_first: 'Be careful: this asks you to pay before you see the item. Pay only when you meet and check it.',
  otp: 'Be careful: never share an OTP or any code you receive, not even with a buyer or seller.',
  upi_trick: 'Be careful: you never need a PIN, a QR scan or a "collect request" to receive money.',
  off_app: 'Be careful: this moves the chat off SnapSell. Keep talking here, so there is a record.',
  link: "Be careful: this message has a link. Don't open it or enter any details on it.",
}

const timeFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

function addOnce(list, message) {
  return list.some((m) => m.id === message.id) ? list : [...list, message]
}

export default function ConversationPage() {
  const { id } = useParams()
  const { subscribe, setUnreadCount } = useChat()
  const [header, setHeader] = useState(null)
  const [messages, setMessages] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [loadingOlder, setLoadingOlder] = useState(false)
  const latest = useRef(0)
  const alive = useRef(true)
  const currentId = useRef(id)
  currentId.current = id

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const markRead = useCallback(async () => {
    const result = await api.post('/api/conversations/' + id + '/read', {})
    if (alive.current && result.ok) setUnreadCount(result.data.count)
  }, [id, setUnreadCount])

  const load = useCallback(async () => {
    const mine = ++latest.current
    const [headerResult, messagesResult] = await Promise.all([
      api.get('/api/conversations/' + id),
      api.get('/api/conversations/' + id + '/messages'),
    ])
    if (!alive.current || mine !== latest.current) return
    if (!headerResult.ok) {
      setHeader(null)
      setError(errorMessage(headerResult))
      return
    }
    setError('')
    setHeader(headerResult.data)
    if (messagesResult.ok) {
      const fresh = messagesResult.data.messages
      const newest = fresh.length > 0 ? fresh[fresh.length - 1].createdAt : null
      setMessages((list) => {
        const known = new Set(fresh.map((m) => m.id))
        const extra = list.filter((m) => !known.has(m.id) && (newest === null || m.createdAt >= newest))
        return [...fresh, ...extra]
      })
      setHasMore(messagesResult.data.hasMore)
      markRead()
    } else {
      setError(errorMessage(messagesResult))
    }
  }, [id, markRead])

  useEffect(() => {
    setHeader(null)
    setMessages([])
    setHasMore(false)
    setError('')
    setText('')
    setSendError('')
    setSending(false)
    setLoadingOlder(false)
    load()
    const unsubscribe = subscribe((event) => {
      if (event.type === 'reconnect') {
        load()
      } else if (event.type === 'message' && event.conversationId === id) {
        setMessages((list) => addOnce(list, event.message))
        if (!event.message.mine) markRead()
      }
    })
    return () => { latest.current += 1; unsubscribe() }
  }, [id, load, markRead, subscribe])

  async function loadOlder() {
    if (loadingOlder || messages.length === 0) return
    const mine = latest.current
    setLoadingOlder(true)
    const result = await api.get('/api/conversations/' + id + '/messages?before=' + messages[0].id)
    if (!alive.current || currentId.current !== id) return
    setLoadingOlder(false)
    if (mine !== latest.current) return
    if (result.ok) {
      setMessages((list) => {
        const known = new Set(list.map((m) => m.id))
        return [...result.data.messages.filter((m) => !known.has(m.id)), ...list]
      })
      setHasMore(result.data.hasMore)
    } else {
      setError(errorMessage(result))
    }
  }

  async function send(event) {
    event.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    setSendError('')
    const result = await api.post('/api/conversations/' + id + '/messages', { text: body })
    if (!alive.current || currentId.current !== id) return
    setSending(false)
    if (result.ok) {
      setMessages((list) => addOnce(list, result.data.message))
      setText('')
    } else {
      setSendError("Couldn't send. Please try again.")
    }
  }

  if (error && !header) {
    return <section><p role="alert">{error}</p></section>
  }
  if (!header) return <section><p className="loading">Loading…</p></section>

  return (
    <section className="chat">
      <div className="chat-head">
        <h1>Chat with {header.otherName}</h1>
        <p><Link to={'/listings/' + header.listing.id}>{header.listing.title}</Link></p>
      </div>
      <p className="safety-tip">Stay safe: meet in a public place, check the item, then pay. Never pay in advance or share an OTP.</p>
      {!header.listing.available && <p className="chat-unavailable">This listing is no longer available.</p>}
      {error && <p role="alert">{error}</p>}
      {hasMore && (
        <button type="button" className="chat-older" onClick={loadOlder} disabled={loadingOlder}>Load older messages</button>
      )}
      <ul className="chat-messages">
        {messages.map((m) => (
          <li key={m.id} className={m.mine ? 'chat-message mine' : 'chat-message'}>
            <strong className="visually-hidden">{m.mine ? 'You' : header.otherName}</strong>
            <span className="visually-hidden">: </span>
            <span className="chat-text">{m.text}</span>
            <span className="visually-hidden"> · </span>
            <time dateTime={m.createdAt}>{timeFormat.format(new Date(m.createdAt))}</time>
            {!m.mine && (m.warnings ?? []).filter((code) => Object.hasOwn(WARNING_TEXT, code)).map((code) => (
              <p key={code} className="scam-warning">{WARNING_TEXT[code]}</p>
            ))}
          </li>
        ))}
      </ul>
      <form className="chat-composer" onSubmit={send}>
        <label>
          <span className="visually-hidden">Message</span>
          <textarea value={text} maxLength={1000} rows={2} placeholder="Write a message" onChange={(e) => setText(e.target.value)} />
        </label>
        <button type="submit" className="button-primary" disabled={sending || text.trim() === ''}>Send</button>
        {sendError && <p role="alert">{sendError}</p>}
      </form>
    </section>
  )
}
