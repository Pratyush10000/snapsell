import { loadSession, clearSession } from './session.js'

export function createApi({ baseUrl, getToken, onUnauthorized, fetchFn = fetch }) {
  async function request(path, options = {}) {
    const token = getToken()
    const headers = { ...options.headers }
    if (token) headers.Authorization = `Bearer ${token}`
    try {
      const res = await fetchFn(baseUrl + path, { ...options, headers })
      const data = await res.json().catch(() => null)
      if (res.status === 401 && token) onUnauthorized()
      return { ok: res.ok, status: res.status, data }
    } catch {
      return { ok: false, status: 0, data: null }
    }
  }

  return {
    get: (path) => request(path),
    post: (path, body) =>
      request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    postForm: (path, formData) => request(path, { method: 'POST', body: formData }),
    del: (path) => request(path, { method: 'DELETE' }),
  }
}

export const api = createApi({
  baseUrl: import.meta.env.VITE_API_URL,
  getToken: () => loadSession()?.token,
  onUnauthorized: () => {
    clearSession()
    window.location.assign('/login')
  },
})

export function errorMessage(result) {
  if (result.data?.error) return result.data.error
  if (result.status === 0) return "Can't reach the server. Please try again."
  return 'Something went wrong. Please try again.'
}
