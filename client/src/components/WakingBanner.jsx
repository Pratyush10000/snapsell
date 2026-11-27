import { useEffect, useState } from 'react'
import { checkHealth, waitForServer } from '../waking.js'

export default function WakingBanner() {
  const [waking, setWaking] = useState(false)

  useEffect(() => {
    waitForServer({
      check: () => checkHealth({ baseUrl: import.meta.env.VITE_API_URL }),
      onWaking: () => setWaking(true),
    }).then(() => setWaking(false))
  }, [])

  if (!waking) return null
  return <p className="banner">Waking up the server, about a minute…</p>
}
