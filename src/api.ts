import type { Note } from './data/notes'

const QUEUE_KEY = 'meister-sync-queue:v1'

interface QueueItem {
  type: 'save' | 'delete'
  note?: Note
  id?: string
  ts: number
}

function loadQueue(): QueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveQueue(items: QueueItem[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-200)))
  } catch {
    /* ignore */
  }
}

export async function fetchNotes(): Promise<Note[]> {
  const res = await fetch('/api/notes')
  if (!res.ok) throw new Error(`GET /api/notes → ${res.status}`)
  return res.json()
}

export async function saveNoteRemote(note: Note): Promise<Note> {
  const res = await fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: note.title,
      contentHtml: note.contentHtml,
      updatedAt: note.updatedAt,
      rev: note.rev,
      pinned: note.pinned,
      icon: note.icon,
    }),
  })
  if (!res.ok) throw new Error(`PUT /api/notes/${note.id} → ${res.status}`)
  return res.json()
}

export async function deleteNoteRemote(id: string): Promise<void> {
  const res = await fetch(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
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
  for (const item of q) {
    try {
      if (item.type === 'save' && item.note) await saveNoteRemote(item.note)
      else if (item.type === 'delete' && item.id) await deleteNoteRemote(item.id)
      else rest.push(item)
      done += 1
    } catch {
      rest.push(item)
    }
  }
  saveQueue(rest)
  return done
}
