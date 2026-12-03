export interface NoteOp {
  id: string
  noteId: string
  seq: number
  clientId: string
  type: 'title' | 'content'
  value: string
  ts: number
}

const keyFor = (noteId: string) => `meister-note-ops:${noteId}`
const CLIENT_KEY = 'meister-client-id'

export function clientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_KEY)
    if (!id) {
      id = `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      localStorage.setItem(CLIENT_KEY, id)
    }
    return id
  } catch {
    return 'client-unknown'
  }
}

function load(noteId: string): NoteOp[] {
  try {
    const raw = localStorage.getItem(keyFor(noteId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function save(noteId: string, ops: NoteOp[]) {
  try {
    localStorage.setItem(keyFor(noteId), JSON.stringify(ops.slice(-500)))
  } catch {
    /* ignore */
  }
}

export function recordNoteOp(noteId: string, type: NoteOp['type'], value: string): NoteOp {
  const ops = load(noteId)
  const op: NoteOp = {
    id: `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    noteId,
    seq: ops.length ? ops[ops.length - 1].seq + 1 : 1,
    clientId: clientId(),
    type,
    value,
    ts: Date.now(),
  }
  save(noteId, [...ops, op])
  return op
}

export function listNoteOps(noteId: string): NoteOp[] {
  return load(noteId)
}
