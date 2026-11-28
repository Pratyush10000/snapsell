import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function siteUrl() {
  const raw = (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? '').trim()
  const origin = raw ? new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).origin : ''
  return { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', origin) }
}

export default defineConfig({
  plugins: [react(), siteUrl()],
  test: { environment: 'jsdom', setupFiles: ['./src/testSetup.js'], clearMocks: true },
})
