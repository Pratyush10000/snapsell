import { it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App.jsx'

vi.mock('./components/WakingBanner.jsx', () => ({ default: () => null }))

it('shows a not-found page with a link to Home for an unknown address', () => {
  window.history.pushState({}, '', '/no-such-page')
  render(<App />)
  expect(screen.getByText("This page doesn't exist.")).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Go to Home' }).getAttribute('href')).toBe('/')
})
