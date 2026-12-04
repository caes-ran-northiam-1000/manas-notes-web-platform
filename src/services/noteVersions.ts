import { storeGet, storeSet } from './localStore'
export interface NoteVersion {
  id: string
  noteId: string
  title: string
  contentHtml: string
  ts: number
  rev?: number
}

const keyFor = (noteId: string) => `meister-note-versions:${noteId}`

function load(noteId: string): NoteVersion[] {
  try {
    const raw = storeGet(keyFor(noteId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function save(noteId: string, versions: NoteVersion[]) {
  try {
    storeSet(keyFor(noteId), JSON.stringify(versions.slice(-60)))
  } catch {
    /* ignore */
  }
}

export function pushNoteVersion(noteId: string, title: string, contentHtml: string, rev?: number): NoteVersion | null {
  const versions = load(noteId)
  const last = versions[versions.length - 1]
  if (last && last.contentHtml === contentHtml && last.title === title) return null
  const version: NoteVersion = {
    id: `ver-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    noteId,
    title,
    contentHtml,
    ts: Date.now(),
    rev,
  }
  save(noteId, [...versions, version])
  return version
}

export function listNoteVersions(noteId: string): NoteVersion[] {
  return load(noteId).slice().reverse()
}
