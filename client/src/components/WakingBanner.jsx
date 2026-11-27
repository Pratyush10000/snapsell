import { useEffect, useState } from 'react'
import { checkHealth, waitForServer } from '../waking.js'

export default function WakingBanner() {
  const [waking, setWaking] = useState(false)

  useEffect(() => {
    let stopped = false
    waitForServer({
      check: () => checkHealth({ baseUrl: import.meta.env.VITE_API_URL }),
      onWaking: () => {
        if (!stopped) setWaking(true)
      },
      shouldStop: () => stopped,
    }).then(() => {
      if (!stopped) setWaking(false)
    })
    return () => {
      stopped = true
    }
  }, [])

  if (!waking) return null
  return <p className="banner">Waking up the server, about a minute…</p>
}
