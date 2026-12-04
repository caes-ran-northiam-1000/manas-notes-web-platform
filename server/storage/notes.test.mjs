import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

// Server storage round-trip: serialize -> parse preserves fields, rev
// conflicts, hashed filenames, trash/restore, sanitization.

const dir = mkdtempSync(path.join(tmpdir(), 'manas-notes-test-'))
process.env.NOTES_DIR = dir

let storage

beforeAll(async () => {
  storage = await import('./notes.mjs')
})

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('server note storage', () => {
  it('round-trips pinned/icon/instructions/rev through write + read', () => {
    const res = storage.writeNote({
      id: 'rt-1',
      title: 'Round trip',
      contentHtml: '<p>hello</p>',
      pinned: true,
      icon: 'mask',
      instructions: 'be terse',
      rev: 0,
    })
    const saved = res.note
    expect(saved.rev).toBe(1)
    const list = storage.listNotes()
    const found = list.find((n) => n.id === 'rt-1')
    expect(found).toMatchObject({ pinned: true, icon: 'mask', instructions: 'be terse', rev: 1 })
    const read = storage.readNote('rt-1')
    expect(read.contentHtml).toBe('<p>hello</p>')
  })

  it('rejects a stale rev with a conflict', () => {
    const res = storage.writeNote(
      { id: 'rt-1', title: 'x', contentHtml: '<p>x</p>', rev: 0 },
      { expectedRev: 0 },
    )
    expect(res.conflict).toBe(true)
    expect(res.note.rev).toBe(1)
  })

  it('keeps unsafe ids in distinct files', () => {
    storage.writeNote({ id: 'a/b', title: 'slash', contentHtml: '<p>s</p>' })
    storage.writeNote({ id: 'a_b', title: 'under', contentHtml: '<p>u</p>' })
    const ids = storage.listNotes().map((n) => n.id)
    expect(ids).toContain('a/b')
    expect(ids).toContain('a_b')
    expect(storage.readNote('a/b').title).toBe('slash')
    expect(storage.readNote('a_b').title).toBe('under')
  })

  it('moves deletes to trash and restores them', () => {
    storage.writeNote({ id: 'trash-me', title: 'T', contentHtml: '<p>t</p>' })
    storage.trashNote('trash-me')
    expect(storage.listTrashedNotes().some((n) => n.id === 'trash-me')).toBe(true)
    const restored = storage.restoreNote('trash-me')
    expect(restored.id).toBe('trash-me')
    expect(storage.listNotes().some((n) => n.id === 'trash-me')).toBe(true)
  })

  it('sanitizes script content on write', () => {
    const saved = storage.writeNote({
      id: 'xss',
      title: 'x',
      contentHtml: '<p onclick="evil()">ok</p><script>alert(1)</script>',
    }).note
    expect(saved.contentHtml).not.toContain('<script')
    expect(saved.contentHtml).not.toContain('onclick')
  })
})
