import { it, expect } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { SessionProvider, useSession } from './SessionContext.jsx'
import { saveSession } from './session.js'

function Who() { const { session } = useSession(); return <p>{session ? `in as ${session.user.name}` : 'logged out'}</p> }
const fromOtherTab = (key) => act(() => { window.dispatchEvent(new StorageEvent('storage', { key })) })

it('follows log out and log in from another tab', () => {
  saveSession({ token: 'tok', user: { id: 'u1', name: 'Asha' } })
  render(<SessionProvider><Who /></SessionProvider>)
  expect(screen.getByText('in as Asha')).toBeTruthy()
  localStorage.removeItem('snapsell.session'); fromOtherTab('snapsell.session')
  expect(screen.getByText('logged out')).toBeTruthy()
  saveSession({ token: 't2', user: { id: 'u2', name: 'Ravi' } }); fromOtherTab('snapsell.session')
  expect(screen.getByText('in as Ravi')).toBeTruthy()
})
it('ignores changes to other keys', () => {
  saveSession({ token: 'tok', user: { id: 'u1', name: 'Asha' } })
  render(<SessionProvider><Who /></SessionProvider>)
  localStorage.removeItem('snapsell.session'); fromOtherTab('something-else')
  expect(screen.getByText('in as Asha')).toBeTruthy()
})
