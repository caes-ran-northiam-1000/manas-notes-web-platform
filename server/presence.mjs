// In-memory presence registry. Per-process, single-server — fine for local
// use (see README). Peers heartbeat via POST /api/presence and are pruned
// after PRESENCE_TTL_MS of silence.
const PRESENCE_TTL_MS = 15000
const presence = new Map()

export const PRESENCE_COLORS = [
  '#0e9e9b', '#3b82f6', '#8b5cf6', '#22c55e', '#f97316', '#ec4899', '#e5484d', '#eab308',
]

function prune(now = Date.now()) {
  for (const [id, p] of presence) if (now - p.ts > PRESENCE_TTL_MS) presence.delete(id)
}

export function presencePeers(noteId) {
  prune()
  return [...presence.values()].filter((p) => !noteId || p.noteId === noteId)
}

export function upsertPresence(body = {}) {
  const clientId = typeof body.clientId === 'string' ? body.clientId.slice(0, 120) : ''
  const noteId = typeof body.noteId === 'string' ? body.noteId.slice(0, 200) : ''
  if (!clientId || !noteId) return null
  // Stable color derived from clientId so a peer keeps the same color.
  let hash = 0
  for (const ch of clientId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  const color = typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color)
    ? body.color
    : PRESENCE_COLORS[hash % PRESENCE_COLORS.length]
  const peer = {
    clientId,
    noteId,
    label: typeof body.label === 'string' ? body.label.slice(0, 120) : '',
    name: typeof body.name === 'string' ? body.name.slice(0, 60) : '',
    color,
    ts: Date.now(),
  }
  presence.set(clientId, peer)
  return peer
}

export function removePresence(clientId) {
  presence.delete(clientId)
}
