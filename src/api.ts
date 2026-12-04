import type { Note } from './data/notes'
import { storeGet, storeSet, storeDelete } from './services/localStore'

const QUEUE_KEY = 'meister-sync-queue:v1'
const TOKEN_KEY = 'meister-api-token:v1'

// ---------------------------------------------------------------------------
// Auth: the server issues a per-install token at GET /api/token. We cache it
// in memory + localStorage and send it as `x-manas-token` on every call.
// ---------------------------------------------------------------------------
let tokenPromise: Promise<string> | null = null

export async function apiToken(): Promise<string> {
  try {
    const cached = storeGet(TOKEN_KEY)
    if (cached) return cached
  } catch {
    /* ignore */
  }
  if (!tokenPromise) {
    tokenPromise = fetch('/api/token')
      .then(async (res) => {
        if (!res.ok) throw new Error(`GET /api/token → ${res.status}`)
        const data = (await res.json()) as { token?: string }
        if (!data?.token) throw new Error('Server did not return a token.')
        try {
          storeSet(TOKEN_KEY, data.token)
        } catch {
          /* ignore */
        }
        return data.token
      })
      .finally(() => {
        tokenPromise = null
      })
  }
  return tokenPromise
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await apiToken()
  const headers = new Headers(init.headers)
  headers.set('x-manas-token', token)
  const res = await fetch(input, { ...init, headers })
  if (res.status === 401) {
    // Token rotated (server reinstall) — refetch once and retry.
    try {
      storeDelete(TOKEN_KEY)
    } catch {
      /* ignore */
    }
    tokenPromise = null
    const retryToken = await apiToken()
    headers.set('x-manas-token', retryToken)
    return fetch(input, { ...init, headers })
  }
  return res
}

export class NoteConflictError extends Error {
  remote: Note
  constructor(remote: Note) {
    super('Revision conflict — remote note is newer.')
    this.name = 'NoteConflictError'
    this.remote = remote
  }
}

// ---------------------------------------------------------------------------
// Sync queue (offline writes flushed later)
// ---------------------------------------------------------------------------
interface QueueItem {
  type: 'save' | 'delete'
  note?: Note
  id?: string
  ts: number
}

function loadQueue(): QueueItem[] {
  try {
    const raw = storeGet(QUEUE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveQueue(items: QueueItem[]) {
  try {
    storeSet(QUEUE_KEY, JSON.stringify(items.slice(-200)))
  } catch {
    /* ignore */
  }
}

export async function fetchNotes(): Promise<Note[]> {
  const res = await apiFetch('/api/notes')
  if (!res.ok) throw new Error(`GET /api/notes → ${res.status}`)
  return res.json()
}

export async function fetchTrashedNotes(): Promise<(Note & { trashed?: boolean })[]> {
  const res = await apiFetch('/api/trash')
  if (!res.ok) throw new Error(`GET /api/trash → ${res.status}`)
  return res.json()
}

export async function restoreTrashedNote(id: string): Promise<Note> {
  const res = await apiFetch(`/api/trash/${encodeURIComponent(id)}/restore`, { method: 'POST' })
  if (!res.ok) throw new Error(`POST /api/trash/${id}/restore → ${res.status}`)
  return res.json()
}

export async function purgeTrashedNote(id: string): Promise<void> {
  const res = await apiFetch(`/api/trash/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`DELETE /api/trash/${id} → ${res.status}`)
}

export async function saveNoteRemote(note: Note): Promise<Note> {
  const res = await apiFetch(`/api/notes/${encodeURIComponent(note.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: note.title,
      contentHtml: note.contentHtml,
      updatedAt: note.updatedAt,
      rev: note.rev,
      pinned: note.pinned,
      icon: note.icon,
      instructions: note.instructions,
    }),
  })
  if (res.status === 409) {
    const data = (await res.json().catch(() => ({}))) as { note?: Note }
    if (data?.note) throw new NoteConflictError(data.note)
  }
  if (!res.ok) throw new Error(`PUT /api/notes/${note.id} → ${res.status}`)
  return res.json()
}

export async function deleteNoteRemote(id: string): Promise<void> {
  const res = await apiFetch(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`DELETE /api/notes/${id} → ${res.status}`)
}

export function queueRemoteSave(note: Note) {
  const q = loadQueue().filter((i) => !(i.type === 'save' && i.note?.id === note.id))
  q.push({ type: 'save', note, ts: Date.now() })
  saveQueue(q)
}

export function queueRemoteDelete(id: string) {
  const q = loadQueue().filter((i) => !(i.type === 'delete' && i.id === id))
  q.push({ type: 'delete', id, ts: Date.now() })
  saveQueue(q)
}

export async function flushRemoteQueue(): Promise<number> {
  const q = loadQueue()
  if (!q.length) return 0
  let done = 0
  const rest: QueueItem[] = []
  const conflicts: Note[] = []
  for (const item of q) {
    try {
      if (item.type === 'save' && item.note) await saveNoteRemote(item.note)
      else if (item.type === 'delete' && item.id) await deleteNoteRemote(item.id)
      else rest.push(item)
      done += 1
    } catch (err) {
      if (err instanceof NoteConflictError) {
        // Surface the conflict and drop the queued write — the next sync
        // pass will show the remote version for the user to resolve.
        conflicts.push(err.remote)
        done += 1
      } else {
        rest.push(item)
      }
    }
  }
  saveQueue(rest)
  if (conflicts.length) {
    window.dispatchEvent(new CustomEvent('note-conflicts', { detail: { remotes: conflicts } }))
  }
  return done
}
