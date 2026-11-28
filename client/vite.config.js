import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function siteUrl() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL
  const url = host ? 'https://' + host.replace(/\/+$/, '') : ''
  return { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', url) }
}

export default defineConfig({
  plugins: [react(), siteUrl()],
  test: { environment: 'jsdom', setupFiles: ['./src/testSetup.js'], clearMocks: true },
})
