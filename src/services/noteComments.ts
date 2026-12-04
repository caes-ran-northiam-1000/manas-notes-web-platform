import { storeGet, storeSet } from './localStore'
export interface NoteComment {
  id: string
  noteId: string
  quote: string
  text: string
  ts: number
  resolved?: boolean
}

const keyFor = (noteId: string) => `meister-note-comments:${noteId}`

function load(noteId: string): NoteComment[] {
  try {
    const raw = storeGet(keyFor(noteId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function save(noteId: string, comments: NoteComment[]) {
  try {
    storeSet(keyFor(noteId), JSON.stringify(comments))
  } catch {
    /* ignore */
  }
}

export function listNoteComments(noteId: string): NoteComment[] {
  return load(noteId).slice().reverse()
}

export function addNoteComment(noteId: string, quote: string, text: string): NoteComment {
  const comment: NoteComment = {
    id: `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    noteId,
    quote: quote.slice(0, 500),
    text: text.slice(0, 2000),
    ts: Date.now(),
  }
  save(noteId, [...load(noteId), comment])
  return comment
}

export function resolveNoteComment(noteId: string, id: string, resolved = true) {
  save(noteId, load(noteId).map((c) => (c.id === id ? { ...c, resolved } : c)))
}
