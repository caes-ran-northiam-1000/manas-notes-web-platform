import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { initialNotes, NOTE_TEMPLATES, type Note } from '../data/notes'
import {
  fetchNotes,
  saveNoteRemote,
  deleteNoteRemote,
  queueRemoteSave,
  queueRemoteDelete,
  flushRemoteQueue,
  apiToken,
  NoteConflictError,
} from '../api'
import { normalizeEditorHtml } from '../utils/markdown'
import { pushNoteVersion } from '../services/noteVersions'
import { storeGet, storeSet } from '../services/localStore'

export const ROOM = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('room') : null
const STORAGE_KEY = ROOM ? `meister-room:${ROOM}:notes:v1` : 'meister-notes:v1'

const normalizeNote = (note: Note): Note => ({
  ...note,
  contentHtml: normalizeEditorHtml(note.contentHtml),
})

function loadLocalNotes(): Note[] {
  try {
    const raw = storeGet(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Note[]
      if (Array.isArray(parsed) && parsed.length) return parsed.map(normalizeNote)
    }
  } catch {
    // corrupted storage — fall back to defaults
  }
  return initialNotes
}

export interface NoteConflict {
  id: string
  local: Note
  remote: Note
}

export type SyncStatus = 'local' | 'synced' | 'offline'

export function useNotes() {
  const [notes, setNotes] = useState<Note[]>(loadLocalNotes)
  const [activeId, setActiveId] = useState(() => notes[0]?.id ?? '')
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local')
  const [conflicts, setConflicts] = useState<NoteConflict[]>([])
  const syncedOnce = useRef(false)
  const notesRef = useRef(notes)
  useEffect(() => {
    notesRef.current = notes
  }, [notes])

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeId) ?? notes[0],
    [notes, activeId],
  )

  // Latest known server rev per note + per-note save chain. Saves are
  // serialized so a stale rev is never sent while an earlier save is in
  // flight (which would cause false 409s on every keystroke burst).
  const revMap = useRef(new Map<string, number>())
  const saveChain = useRef(new Map<string, Promise<void>>())

  const pushConflict = useCallback((local: Note, remote: Note) => {
    setConflicts((cs) => [...cs.filter((c) => c.id !== local.id), { id: local.id, local, remote }])
  }, [])

  const persist = useCallback((next: Note[]) => {
    setNotes(next)
    try {
      storeSet(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // storage full or unavailable — keep in-memory state
    }
  }, [])

  const markSynced = useCallback(
    (id: string, saved: Note) => {
      setNotes((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, updatedAt: saved.updatedAt, rev: saved.rev } : n))
        try {
          storeSet(STORAGE_KEY, JSON.stringify(next))
        } catch {
          /* ignore */
        }
        return next
      })
    },
    [],
  )

  const pushSave = useCallback(
    (note: Note) => {
      const prev = saveChain.current.get(note.id) ?? Promise.resolve()
      const next = prev.then(async () => {
        const latest = notesRef.current.find((n) => n.id === note.id) ?? note
        const rev = revMap.current.get(note.id) ?? latest.rev
        try {
          const saved = await saveNoteRemote({ ...latest, rev })
          if (typeof saved.rev === 'number') revMap.current.set(note.id, saved.rev)
          markSynced(note.id, saved)
        } catch (err) {
          if (err instanceof NoteConflictError) {
            pushConflict(latest, err.remote)
          } else {
            setSyncStatus('offline')
            queueRemoteSave(latest)
          }
        }
      })
      saveChain.current.set(note.id, next)
      return next
    },
    [markSynced, pushConflict],
  )

  const remoteSave = useCallback(
    (note: Note) => {
      if (syncStatus !== 'offline') void pushSave(note)
      else queueRemoteSave(note)
    },
    [pushSave, syncStatus],
  )

  // Pull the authoritative note list from the server (first sync + trash).
  const reloadNotes = useCallback(async () => {
    try {
      const remote = (await fetchNotes()).map(normalizeNote)
      if (!remote.length) return
      persist(remote)
      setActiveId((prev) => (remote.some((n) => n.id === prev) ? prev : remote[0]!.id))
      syncedOnce.current = true
      setSyncStatus('synced')
    } catch {
      /* offline */
    }
  }, [persist])

  // Initial sync.
  useEffect(() => {
    let cancelled = false
    fetchNotes()
      .then((remote) => {
        if (cancelled || !remote.length) return
        const normalized = remote.map(normalizeNote)
        persist(normalized)
        setActiveId((prev) => (normalized.some((n) => n.id === prev) ? prev : normalized[0]!.id))
        setSyncStatus('synced')
        syncedOnce.current = true
      })
      .catch(() => setSyncStatus('offline'))
    return () => {
      cancelled = true
    }
  }, [persist])

  // Conflict detection: SSE push + slow fallback poll.
  useEffect(() => {
    const check = async () => {
      if (!syncedOnce.current) return
      try {
        const remote = (await fetchNotes()).map(normalizeNote)
        const next: NoteConflict[] = []
        for (const r of remote) {
          const local = notesRef.current.find((n) => n.id === r.id)
          if (!local || local.contentHtml === r.contentHtml) continue
          const remoteNewer = (r.rev ?? 0) > (local.rev ?? 0) || (r.updatedAt ?? 0) > (local.updatedAt ?? 0)
          if (remoteNewer) next.push({ id: r.id, local, remote: r })
        }
        setConflicts(next)
      } catch {
        /* offline */
      }
    }
    let es: EventSource | null = null
    let cancelled = false
    apiToken()
      .then((token) => {
        if (cancelled) return
        es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`)
        es.addEventListener('notes-changed', () => void check())
      })
      .catch(() => {})
    const onConflicts = (e: Event) => {
      const remotes = (e as CustomEvent<{ remotes?: Note[] }>).detail?.remotes ?? []
      for (const remote of remotes) {
        const local = notesRef.current.find((n) => n.id === remote.id)
        if (local && local.contentHtml !== remote.contentHtml) pushConflict(local, remote)
      }
    }
    window.addEventListener('note-conflicts', onConflicts)
    const t = setInterval(check, 60000)
    const onVis = () => {
      if (document.visibilityState === 'visible') void check()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', check)
    return () => {
      cancelled = true
      es?.close()
      window.removeEventListener('note-conflicts', onConflicts)
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', check)
    }
  }, [pushConflict])

  // Offline queue flush.
  useEffect(() => {
    const flush = async () => {
      try {
        const n = await flushRemoteQueue()
        if (n) setSyncStatus('synced')
      } catch {
        setSyncStatus('offline')
      }
    }
    void flush()
    const t = setInterval(flush, 10000)
    window.addEventListener('online', flush)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', flush)
    }
  }, [])

  const updateNote = useCallback(
    (id: string, patch: Partial<Note>) => {
      const next = notesRef.current.map((n) => (n.id === id ? { ...n, ...patch } : n))
      persist(next)
      const updated = next.find((n) => n.id === id)
      if (updated) {
        if (patch.contentHtml !== undefined || patch.title !== undefined) {
          pushNoteVersion(id, updated.title, updated.contentHtml, updated.rev)
        }
        remoteSave(updated)
      }
    },
    [persist, remoteSave],
  )

  const handleNewNote = useCallback(
    (templateId?: string) => {
      const tpl = NOTE_TEMPLATES.find((t) => t.id === templateId) ?? NOTE_TEMPLATES[0]!
      const id = `note-${Date.now().toString(36)}`
      const note: Note = {
        id,
        title: tpl.title,
        icon: 'page',
        contentHtml: tpl.contentHtml.replaceAll('{{date}}', new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })),
      }
      persist([note, ...notesRef.current])
      setActiveId(id)
      remoteSave(note)
    },
    [persist, remoteSave],
  )

  const handleCreateNote = useCallback(
    (title: string, contentHtml: string) => {
      const id = `note-${Date.now().toString(36)}`
      const note: Note = { id, title: title.trim() || 'AI note', icon: 'page', contentHtml: normalizeEditorHtml(contentHtml) }
      persist([note, ...notesRef.current])
      setActiveId(id)
      remoteSave(note)
    },
    [persist, remoteSave],
  )

  const handleTogglePin = useCallback(
    (id: string) => persist(notesRef.current.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))),
    [persist],
  )

  const handleDuplicateNote = useCallback(
    (id: string) => {
      const src = notesRef.current.find((n) => n.id === id)
      if (!src) return
      const copy: Note = {
        ...src,
        id: `note-${Date.now().toString(36)}`,
        title: `${src.title} copy`,
        pinned: false,
      }
      persist([copy, ...notesRef.current])
      setActiveId(copy.id)
      remoteSave(copy)
    },
    [persist, remoteSave],
  )

  const handleDeleteNote = useCallback(
    (id: string) => {
      const next = notesRef.current.filter((n) => n.id !== id)
      persist(next)
      setActiveId((prev) => (prev === id ? next[0]?.id ?? '' : prev))
      if (syncStatus !== 'offline') {
        deleteNoteRemote(id)
          .then(() => setConflicts((cs) => cs.filter((c) => c.id !== id)))
          .catch(() => {
            setSyncStatus('offline')
            queueRemoteDelete(id)
          })
      }
    },
    [persist, syncStatus],
  )

  const keepLocalConflict = useCallback(() => {
    const c = conflicts[0]
    if (!c) return
    const latest = notesRef.current.find((n) => n.id === c.id) ?? c.local
    saveNoteRemote({ ...latest, rev: c.remote.rev })
      .then((saved) => {
        if (typeof saved.rev === 'number') revMap.current.set(c.id, saved.rev)
        markSynced(c.id, saved)
        setConflicts((cs) => cs.filter((x) => x.id !== c.id))
      })
      .catch(() => {
        setSyncStatus('offline')
        queueRemoteSave({ ...latest, rev: c.remote.rev })
      })
  }, [conflicts, markSynced])

  const useRemoteConflict = useCallback(() => {
    const c = conflicts[0]
    if (!c) return
    const merged: Note = {
      ...c.remote,
      pinned: c.local.pinned,
      icon: c.local.icon,
      instructions: c.local.instructions ?? c.remote.instructions,
    }
    persist(notesRef.current.map((n) => (n.id === c.id ? merged : n)))
    setConflicts((cs) => cs.filter((x) => x.id !== c.id))
    saveNoteRemote(merged)
      .then((saved) => {
        if (typeof saved.rev === 'number') revMap.current.set(c.id, saved.rev)
        markSynced(c.id, saved)
      })
      .catch(() => {
        setSyncStatus('offline')
        queueRemoteSave(merged)
      })
  }, [conflicts, markSynced, persist])

  return {
    notes,
    setNotes,
    activeId,
    setActiveId,
    activeNote,
    syncStatus,
    conflicts,
    updateNote,
    reloadNotes,
    handleNewNote,
    handleCreateNote,
    handleTogglePin,
    handleDuplicateNote,
    handleDeleteNote,
    keepLocalConflict,
    useRemoteConflict,
  }
}
