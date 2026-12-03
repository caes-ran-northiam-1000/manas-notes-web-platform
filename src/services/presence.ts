import { clientId } from './noteOps'

export interface PresencePeer {
  clientId: string
  noteId: string
  ts: number
  label?: string
}

const CHANNEL = 'meister-presence'
const KEY = 'meister-presence-state'
const me = clientId()
let channel: BroadcastChannel | null = null
try {
  channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null
} catch {
  channel = null
}

function readAll(): Record<string, PresencePeer> {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeAll(map: Record<string, PresencePeer>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

export function heartbeatPresence(noteId: string, label?: string) {
  const map = readAll()
  map[me] = { clientId: me, noteId, ts: Date.now(), label }
  writeAll(map)
  channel?.postMessage({ type: 'presence', noteId })
  void fetch('/api/presence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: me, noteId, label }),
  }).catch(() => {})
}

export async function syncRemotePresence(): Promise<void> {
  try {
    const res = await fetch('/api/presence')
    if (!res.ok) return
    const data = (await res.json()) as { peers?: PresencePeer[] }
    const peers = Array.isArray(data.peers) ? data.peers : []
    if (!peers.length) return
    const map = readAll()
    for (const p of peers) {
      if (p?.clientId && p.noteId && typeof p.ts === 'number') map[p.clientId] = p
    }
    writeAll(map)
  } catch {
    /* offline/local fallback */
  }
}

export function clearPresence() {
  const map = readAll()
  delete map[me]
  writeAll(map)
}

export function listPresencePeers(noteId: string, maxAgeMs = 8000): PresencePeer[] {
  const now = Date.now()
  return Object.values(readAll()).filter((p) => p.noteId === noteId && p.clientId !== me && now - p.ts < maxAgeMs)
}

export function listPresenceAll(maxAgeMs = 8000): PresencePeer[] {
  const now = Date.now()
  return Object.values(readAll()).filter((p) => now - p.ts < maxAgeMs)
}

export function presenceSelfId(): string {
  return me
}
