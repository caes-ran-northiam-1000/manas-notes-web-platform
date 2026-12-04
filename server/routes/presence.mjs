// /api/presence routes.
import { readJson, json } from '../http.mjs'
import { presencePeers, upsertPresence } from '../presence.mjs'

export async function handlePresence(req, res, url) {
  if (req.method === 'POST') {
    const body = await readJson(req)
    const peer = upsertPresence(body)
    if (!peer) return json(req, res, 400, { error: 'clientId and noteId are required' })
    return json(req, res, 200, { ok: true })
  }
  if (req.method === 'GET') {
    return json(req, res, 200, { peers: presencePeers(url.searchParams.get('noteId') ?? undefined) })
  }
  if (req.method === 'DELETE') {
    // Heartbeat clients can explicitly leave.
    try {
      const body = await readJson(req)
      const { removePresence } = await import('../presence.mjs')
      if (body?.clientId) removePresence(String(body.clientId).slice(0, 120))
    } catch {
      /* no body */
    }
    return json(req, res, 200, { ok: true })
  }
  return json(req, res, 405, { error: 'method not allowed' })
}
