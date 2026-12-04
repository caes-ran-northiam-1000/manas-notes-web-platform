// File-backed note storage.
//
// Layout:
//   <NOTES_DIR>/<slug>-<idhash>.md   one file per note
//   <NOTES_DIR>/.trash/              deleted notes moved here (recoverable)
//
// Each file is Markdown/HTML content under a JSON frontmatter block:
//   ---
//   {"id":"...","title":"...","rev":3,"pinned":true,"icon":"page",...}
//   ---
//   <contentHtml>
//
// The filename is derived deterministically from the note id
// (slug + truncated sha256), so ids that sanitize to the same slug can never
// collide. The real id always lives in the frontmatter.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { sanitizeNoteHtml } from '../sanitize.mjs'

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))
export const NOTES_DIR = path.resolve(process.env.NOTES_DIR || path.join(root, 'notes'))
export const TRASH_DIR = path.join(NOTES_DIR, '.trash')

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/

export function slugify(id) {
  const slug = String(id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || 'note'
}

export function idHash(id) {
  return crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 12)
}

export function notePath(id) {
  return path.join(NOTES_DIR, `${slugify(id)}-${idHash(id)}.md`)
}

function parseLegacyMeta(lines) {
  // Pre-JSON frontmatter: `key: <json-or-raw>` per line.
  const meta = {}
  for (const line of lines) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const key = line.slice(0, i).trim()
    const raw = line.slice(i + 1).trim()
    try {
      meta[key] = JSON.parse(raw)
    } catch {
      meta[key] = raw
    }
  }
  return meta
}

export function parseFrontmatter(raw) {
  const m = raw.match(FRONTMATTER_RE)
  if (!m) return null
  let meta
  try {
    meta = JSON.parse(m[1])
  } catch {
    meta = parseLegacyMeta(m[1].split('\n'))
  }
  if (!meta || typeof meta !== 'object') return null
  return {
    id: typeof meta.id === 'string' && meta.id ? meta.id : undefined,
    title: typeof meta.title === 'string' ? meta.title : undefined,
    contentHtml: sanitizeNoteHtml(m[2].replace(/\n$/, '')),
    updatedAt: typeof meta.updatedAt === 'number' ? meta.updatedAt : undefined,
    rev: typeof meta.rev === 'number' ? meta.rev : undefined,
    pinned: meta.pinned === true,
    icon: meta.icon === 'mask' ? 'mask' : meta.icon === 'page' ? 'page' : undefined,
    instructions: typeof meta.instructions === 'string' ? meta.instructions : undefined,
    trashedAt: typeof meta.trashedAt === 'number' ? meta.trashedAt : undefined,
  }
}

export function serialize(note) {
  const meta = {
    id: note.id,
    title: note.title,
    updatedAt: note.updatedAt ?? null,
    rev: note.rev ?? null,
  }
  if (note.pinned) meta.pinned = true
  if (note.icon) meta.icon = note.icon
  if (note.instructions) meta.instructions = note.instructions
  return `---\n${JSON.stringify(meta)}\n---\n${note.contentHtml}\n`
}

function parseNoteFile(file) {
  try {
    const parsed = parseFrontmatter(fs.readFileSync(file, 'utf8'))
    if (!parsed) return null
    return {
      ...parsed,
      id: parsed.id ?? path.basename(file, '.md'),
      title: parsed.title ?? path.basename(file, '.md'),
    }
  } catch {
    return null
  }
}

export function listNotes() {
  if (!fs.existsSync(NOTES_DIR)) return []
  return fs
    .readdirSync(NOTES_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseNoteFile(path.join(NOTES_DIR, f)))
    .filter(Boolean)
    .sort((a, b) => a.title.localeCompare(b.title))
}

export function readNote(id) {
  const file = notePath(id)
  if (fs.existsSync(file)) {
    const note = parseNoteFile(file)
    if (note && note.id === id) return note
  }
  // Fallback for pre-hash filenames: scan frontmatter ids.
  return listNotes().find((n) => n.id === id) ?? null
}

// Rename legacy/plain filenames to the deterministic slug-hash name.
// Returns true when a rename happened.
function migrateFileName(file, id) {
  const expected = notePath(id)
  if (path.resolve(file) === expected) return false
  if (fs.existsSync(expected)) return false // shouldn't happen; keep both safe
  try {
    fs.renameSync(file, expected)
    return true
  } catch {
    return false
  }
}

export function migrateNoteFiles() {
  if (!fs.existsSync(NOTES_DIR)) return 0
  let moved = 0
  for (const f of fs.readdirSync(NOTES_DIR)) {
    if (!f.endsWith('.md')) continue
    const file = path.join(NOTES_DIR, f)
    const note = parseNoteFile(file)
    const id = note?.id ?? f.replace(/\.md$/, '')
    if (migrateFileName(file, id)) moved += 1
  }
  return moved
}

// Atomic write: temp file in the same dir + rename.
function atomicWrite(file, contents) {
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
  fs.writeFileSync(tmp, contents)
  fs.renameSync(tmp, file)
}

/**
 * Persist a note. `expectedRev`, when a finite number, must equal the stored
 * rev — otherwise returns { conflict: true, note: <remote> } so the caller can
 * surface a 409. A missing expectedRev is treated as first-write (legacy
 * clients / offline-created notes) and allowed.
 */
export function writeNote(input, { expectedRev } = {}) {
  const id = String(input.id || '')
  if (!id) throw new Error('note id is required')
  const file = notePath(id)
  const prev = fs.existsSync(file) ? parseNoteFile(file) : null

  if (prev && typeof expectedRev === 'number' && Number.isFinite(expectedRev) && expectedRev !== prev.rev) {
    return { conflict: true, note: prev }
  }

  const note = {
    id,
    title: typeof input.title === 'string' ? input.title : prev?.title ?? id,
    contentHtml: sanitizeNoteHtml(typeof input.contentHtml === 'string' ? input.contentHtml : prev?.contentHtml ?? ''),
    pinned: input.pinned === true || input.pinned === 'true' ? true : prev?.pinned === true,
    icon: input.icon === 'mask' || input.icon === 'page' ? input.icon : prev?.icon,
    instructions: typeof input.instructions === 'string' ? input.instructions.slice(0, 4000) : prev?.instructions,
    updatedAt: Date.now(),
    rev: (prev?.rev ?? 0) + 1,
  }
  fs.mkdirSync(NOTES_DIR, { recursive: true })
  atomicWrite(file, serialize(note))
  return { note }
}

export function trashNote(id) {
  // Primary path: deterministic filename. Fallback: legacy filename scan.
  let src = fs.existsSync(notePath(id)) ? notePath(id) : null
  if (!src) {
    const found = listNotes().find((n) => n.id === id)
    if (!found) return null
    const legacy = path.join(NOTES_DIR, `${slugify(id)}.md`)
    src = fs.existsSync(legacy) ? legacy : null
    if (!src) return null
  }
  return moveToTrash(src, id)
}

function moveToTrash(src, id) {
  fs.mkdirSync(TRASH_DIR, { recursive: true })
  const dest = path.join(TRASH_DIR, `${path.basename(src, '.md')}.${Date.now().toString(36)}.md`)
  fs.renameSync(src, dest)
  const note = parseNoteFile(dest)
  return note ? { ...note, trashedAt: Date.now() } : { id }
}

export function listTrashedNotes() {
  if (!fs.existsSync(TRASH_DIR)) return []
  return fs
    .readdirSync(TRASH_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseNoteFile(path.join(TRASH_DIR, f)))
    .filter(Boolean)
    .map((n) => ({ ...n, trashed: true }))
    .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0))
}

export function findTrashFile(id) {
  if (!fs.existsSync(TRASH_DIR)) return null
  for (const f of fs.readdirSync(TRASH_DIR)) {
    if (!f.endsWith('.md')) continue
    const note = parseNoteFile(path.join(TRASH_DIR, f))
    if (note?.id === id) return path.join(TRASH_DIR, f)
  }
  return null
}

export function restoreNote(id) {
  const src = findTrashFile(id)
  if (!src) return null
  const note = parseNoteFile(src)
  if (!note) return null
  const dest = notePath(note.id)
  // If a live note with the same id exists, keep the trashed copy's rev+1.
  fs.mkdirSync(NOTES_DIR, { recursive: true })
  if (fs.existsSync(dest)) {
    const prev = parseNoteFile(dest)
    note.rev = (prev?.rev ?? note.rev ?? 0) + 1
    note.updatedAt = Date.now()
    atomicWrite(dest, serialize(note))
    fs.rmSync(src, { force: true })
  } else {
    fs.renameSync(src, dest)
  }
  return note
}

export function destroyTrashedNote(id) {
  const src = findTrashFile(id)
  if (!src) return false
  fs.rmSync(src, { force: true })
  return true
}

const SEED_NOTES = [
  {
    id: 'impetus',
    title: 'New Page',
    icon: 'page',
    contentHtml: `<h2 class="doc-word">impetus</h2>
<p class="doc-phonetic">/ˈɪmpɪtəs/</p>
<p><strong>Impetus</strong> (pronounced IM-puh-tuhs) is a noun meaning a driving force, encouragement, or incentive that triggers an action or speeds up a process.</p>
<h3>Usage Examples</h3>
<ul><li>"New funding gave fresh impetus to the medical research project."</li></ul>
<h3>Synonyms</h3>
<ul><li>Driving force</li><li>Stimulus</li><li>Incentive</li><li>Momentum</li><li>Impulse</li><li>Catalyst</li></ul>`,
  },
  {
    id: 'maslow',
    title: "Maslow's pyramid",
    icon: 'page',
    contentHtml: `<h2 class="doc-word">Maslow's pyramid</h2>
<p>Maslow's hierarchy of needs is a motivational theory in psychology comprising a five-tier model of human needs.</p>`,
  },
]

export function ensureSeeded() {
  fs.mkdirSync(NOTES_DIR, { recursive: true })
  fs.mkdirSync(TRASH_DIR, { recursive: true })
  migrateNoteFiles()
  if (fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith('.md')).length === 0) {
    for (const n of SEED_NOTES) writeNote(n)
    console.log(`Seeded ${SEED_NOTES.length} notes into ${NOTES_DIR}`)
  }
}
