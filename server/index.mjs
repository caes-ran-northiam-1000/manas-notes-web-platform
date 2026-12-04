// Manas Notes server — local-first file-backed notes + AI proxy.
//
//   node server/index.mjs        (npm run server / npm start)
//
// Bound to 127.0.0.1 only. All /api/* routes (except /api/health and
// /api/token) require the per-install token from .server-token, sent as the
// `x-manas-token` header (or ?token= for the SSE stream).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { serverToken, originAllowed, tokenOk } from './auth.mjs'
import { json, preflight, readJson, HttpError } from './http.mjs'
import { ensureSeeded, NOTES_DIR } from './storage/notes.mjs'
import { handleNotes } from './routes/notes.mjs'
import { handlePresence } from './routes/presence.mjs'
import { handleEvents } from './routes/events.mjs'
import { handleStatic } from './routes/static.mjs'
import { handleAIChat, handleAIAction, handleAIProviders, handleAIStream, rateLimitOk } from './ai/service.mjs'
import { broadcast } from './events.mjs'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = Number(process.env.PORT || 8787)
const HOST = process.env.HOST || '127.0.0.1'

ensureSeeded()

// Push note changes to connected SSE clients instead of relying on polling.
let watchTimer = null
const watchDir = (dir) => {
  try {
    fs.watch(dir, () => {
      if (watchTimer) return
      watchTimer = setTimeout(() => {
        watchTimer = null
        broadcast('notes-changed', { what: 'fs' })
      }, 200)
    })
  } catch {
    /* dir may not exist yet */
  }
}
watchDir(NOTES_DIR)
watchDir(path.join(NOTES_DIR, '.trash'))

const server = http.createServer(async (req, res) => {
  // decodeURIComponent can throw on malformed %-sequences — keep inside try.
  let pathname
  let url
  try {
    url = new URL(req.url, `http://${HOST}:${PORT}`)
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return json(req, res, 400, { error: 'Malformed URL.' })
  }

  if (req.method === 'OPTIONS') return preflight(req, res)

  if (!originAllowed(req)) {
    return json(req, res, 403, { error: 'Origin not allowed.' })
  }

  try {
    if (pathname === '/api/health') return json(req, res, 200, { ok: true, dir: NOTES_DIR })

    // The token endpoint is only useful same-origin: browsers on other
    // origins cannot read the response (no CORS grant), and every other
    // endpoint requires the token anyway.
    if (pathname === '/api/token' && req.method === 'GET') {
      return json(req, res, 200, { token: serverToken() })
    }

    if (pathname.startsWith('/api/')) {
      if (!tokenOk(req)) return json(req, res, 401, { error: 'Missing or invalid token.' })

      const meta = { ip: req.socket.remoteAddress || '' }

      if (pathname === '/api/events' && req.method === 'GET') return handleEvents(req, res)
      if (pathname === '/api/presence') return await handlePresence(req, res, url)

      if (pathname === '/api/ai/providers' && req.method === 'GET') {
        const result = await handleAIProviders()
        return json(req, res, result.status, result.body)
      }

      if ((pathname === '/api/ai/chat' || pathname === '/api/ai/action' || pathname === '/api/ai/stream') && req.method === 'POST') {
        const limit = rateLimitOk(meta.ip)
        if (!limit.ok) {
          return json(req, res, 429, { success: false, error: `Rate limited — try again in ${limit.retryAfterSec}s.` }, { 'Retry-After': String(limit.retryAfterSec) })
        }
        const body = await readJson(req)
        if (pathname === '/api/ai/chat') {
          const result = await handleAIChat(body, meta)
          return json(req, res, result.status, result.body)
        }
        if (pathname === '/api/ai/action') {
          const result = await handleAIAction(body, meta)
          return json(req, res, result.status, result.body)
        }
        return await handleAIStream(req, res, body, meta)
      }

      const handled = await handleNotes(req, res, url)
      if (handled !== false) return

      if (pathname.startsWith('/api/')) return json(req, res, 404, { error: 'not found' })
    }

    if (req.method === 'GET') return handleStatic(req, res, pathname)
    json(req, res, 405, { error: 'method not allowed' })
  } catch (err) {
    if (err instanceof HttpError) return json(req, res, err.status, { error: err.message })
    if (res.headersSent) {
      try { res.end() } catch { /* ignore */ }
      return
    }
    json(req, res, 500, { error: String(err?.message || err) })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`Notes server → http://${HOST}:${PORT}`)
  console.log(`Notes folder → ${NOTES_DIR}`)
  console.log('API token → stored in .server-token (fetch /api/token from the app)')
})
