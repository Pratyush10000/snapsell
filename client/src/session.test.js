import { it, expect } from 'vitest'
import { saveSession, loadSession, clearSession } from './session.js'
it('saves, loads and clears the session', () => {
  saveSession({ token: 't', user: { id: '1', name: 'Asha' } })
  expect(loadSession()).toEqual({ token: 't', user: { id: '1', name: 'Asha' } })
  clearSession(); expect(loadSession()).toBeNull()
})
