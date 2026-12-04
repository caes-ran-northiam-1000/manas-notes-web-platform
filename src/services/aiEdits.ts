import { storeGet, storeSet } from './localStore'

// Undo stack for AI-applied edits, per note. Each entry stores the note HTML
// before and after the edit so "undo last AI edit" can restore it exactly.

const KEY = 'manas-ai-edits:v1'
const MAX = 30

export interface AIEditRecord {
  ts: number
  beforeHtml: string
  afterHtml: string
}

type EditMap = Record<string, AIEditRecord[]>

function load(): EditMap {
  try {
    const raw = storeGet(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as EditMap
      if (parsed && typeof parsed === 'object') return parsed
    }
  } catch {
    /* ignore */
  }
  return {}
}

function save(map: EditMap) {
  storeSet(KEY, JSON.stringify(map))
}

export function recordAIEdit(noteId: string, beforeHtml: string, afterHtml: string) {
  if (!noteId || beforeHtml === afterHtml) return
  const map = load()
  const list = map[noteId] ?? []
  list.push({ ts: Date.now(), beforeHtml, afterHtml })
  map[noteId] = list.slice(-MAX)
  save(map)
}

/** Pop and return the most recent AI edit for undo. */
export function popAIEdit(noteId: string): AIEditRecord | null {
  const map = load()
  const list = map[noteId]
  if (!list?.length) return null
  const rec = list.pop()!
  if (!list.length) delete map[noteId]
  save(map)
  return rec
}

export function aiEditCount(noteId: string): number {
  return load()[noteId]?.length ?? 0
}
