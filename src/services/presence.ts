import { apiFetch } from '../api'
import { storeGet, storeSet } from './localStore'

const CLIENT_KEY = 'meister-client-id'

function clientId(): string {
  try {
    let id = storeGet(CLIENT_KEY)
    if (!id) {
      id = `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      storeSet(CLIENT_KEY, id)
    }
    return id
  } catch {
    return 'client-unknown'
  }
}

export interface PresencePeer {
  clientId: string
  noteId: string
  ts: number
  label?: string
  name?: string
  color?: string
}

const CHANNEL = 'meister-presence'
const KEY = 'meister-presence-state'
const NAME_KEY = 'meister-user-name'
const me = clientId()
let channel: BroadcastChannel | null = null
try {
  channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null
} catch {
  channel = null
}

export function presenceName(): string {
  try {
    const saved = storeGet(NAME_KEY)
    if (saved?.trim()) return saved.trim()
  } catch {
    /* ignore */
  }
  return `User ${me.slice(-4).toUpperCase()}`
}

export function setPresenceName(name: string) {
  try {
    storeSet(NAME_KEY, name.slice(0, 60))
  } catch {
    /* ignore */
  }
}

function readAll(): Record<string, PresencePeer> {
  try {
    const raw = storeGet(KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeAll(map: Record<string, PresencePeer>) {
  try {
    storeSet(KEY, JSON.stringify(map))
  } catch {
    /* ignore */
  }
}

export function heartbeatPresence(noteId: string, label?: string) {
  const map = readAll()
  map[me] = { clientId: me, noteId, ts: Date.now(), label, name: presenceName() }
  writeAll(map)
  channel?.postMessage({ type: 'presence', noteId })
  void apiFetch('/api/presence', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: me, noteId, label, name: presenceName() }),
  }).catch(() => {})
}

export async function syncRemotePresence(): Promise<void> {
  try {
    const res = await apiFetch('/api/presence')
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
  void apiFetch('/api/presence', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: me }),
  }).catch(() => {})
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
