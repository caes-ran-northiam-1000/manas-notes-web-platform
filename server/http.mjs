// HTTP helpers: bounded body reading, JSON responses, CORS.
import { allowedCorsOrigin } from './auth.mjs'

export const MAX_BODY_BYTES = 2 * 1024 * 1024 // 2 MB

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > limit) {
        // Drain the rest of the body so the socket stays usable for the 413.
        req.removeAllListeners('data')
        req.resume()
        reject(new HttpError(413, `Request body exceeds ${Math.round(limit / 1024 / 1024)} MB limit.`))
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export async function readJson(req, limit) {
  const raw = await readBody(req, limit)
  if (!raw.trim()) return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'Invalid JSON body.')
  }
}

function corsHeaders(req) {
  const origin = allowedCorsOrigin(req)
  const headers = {}
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin
    headers.Vary = 'Origin'
  }
  return headers
}

export function json(req, res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(req),
    ...extraHeaders,
  })
  res.end(body)
}

export function preflight(req, res) {
  res.writeHead(204, {
    ...corsHeaders(req),
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-manas-token',
    'Access-Control-Max-Age': '600',
  })
  res.end()
}
