// Per-install auth token + origin checks.
// The token is generated once and stored in <root>/.server-token (mode 0600).
// The frontend fetches it from GET /api/token (same-origin only in practice,
// because cross-origin pages cannot read the response without CORS) and then
// sends it back as the `x-manas-token` header on every API call.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const TOKEN_FILE = path.join(root, '.server-token')

let cached = null

export function serverToken() {
  if (cached) return cached
  try {
    const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim()
    if (existing.length >= 16) {
      cached = existing
      return cached
    }
  } catch {
    /* first run */
  }
  cached = crypto.randomBytes(24).toString('hex')
  fs.writeFileSync(TOKEN_FILE, cached, { mode: 0o600 })
  return cached
}

export function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]'
}

// Requests without an Origin header come from non-browser clients or
// same-origin navigations — allow them. Browser cross-origin requests always
// carry Origin, and we only allow loopback origins.
export function originAllowed(req) {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return isLoopbackHost(new URL(origin).hostname)
  } catch {
    return false
  }
}

export function allowedCorsOrigin(req) {
  const origin = req.headers.origin
  if (origin && originAllowed(req)) return origin
  return null
}

export function tokenOk(req) {
  const header = req.headers['x-manas-token']
  if (typeof header === 'string' && header === serverToken()) return true
  // EventSource cannot set headers — accept ?token= on GET requests only.
  if (req.method === 'GET') {
    try {
      const url = new URL(req.url, 'http://localhost')
      if (url.searchParams.get('token') === serverToken()) return true
    } catch {
      /* ignore */
    }
  }
  return false
}
