import { useEffect, useMemo, useRef, useState } from 'react'
import { PanelLeft } from 'lucide-react'
import SidePanel from './components/SidePanel'
import type { RailView } from './components/SidebarRail'
import SettingsPanel from './components/SettingsPanel'
import Editor from './components/Editor'
import TasksBoard from './components/TasksBoard'
import AgendaView from './components/views/AgendaView'
import TrashView from './components/views/TrashView'
import QuickSwitch from './components/QuickSwitch'
import ProjectsView from './components/views/ProjectsView'
import ReportsView from './components/views/ReportsView'
import MindMapView from './components/views/MindMapView'
import AIPage from './components/AIPage'
import RightDock from './components/RightDock'
import { initialNotes, NOTE_TEMPLATES, type Note } from './data/notes'
import { loadBoard, BOARD_KEY, type BoardState } from './data/tasks'
import { fetchNotes, saveNoteRemote, deleteNoteRemote, queueRemoteSave, queueRemoteDelete, flushRemoteQueue } from './api'
import { normalizeEditorHtml } from './utils/markdown'
import { recordNoteOp } from './services/noteOps'
import { pushNoteVersion } from './services/noteVersions'

const ROOM = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('room') : null
const STORAGE_KEY = ROOM ? `meister-room:${ROOM}:notes:v1` : 'meister-notes:v1'

const normalizeNote = (note: Note): Note => ({
  ...note,
  contentHtml: normalizeEditorHtml(note.contentHtml),
})

function loadLocalNotes(): Note[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Note[]
      if (Array.isArray(parsed) && parsed.length) return parsed.map(normalizeNote)
    }
  } catch {
    // corrupted storage — fall back to defaults
  }
  return initialNotes
}

export default function App() {
  const [view, setView] = useState<RailView>('notes')
  const [board, setBoard] = useState<BoardState>(loadBoard)
  const [notes, setNotes] = useState<Note[]>(loadLocalNotes)
  const [activeId, setActiveId] = useState(() => notes[0]?.id ?? '')
  const [syncStatus, setSyncStatus] = useState<'local' | 'synced' | 'offline'>('local')
  const [switchOpen, setSwitchOpen] = useState(false)
  const [taskJump, setTaskJump] = useState<string | null>(null)
  const [taskJumpNonce, setTaskJumpNonce] = useState(0)
  const [boardFocus, setBoardFocus] = useState<{ tab: 'tasks' | 'documents' | 'chat'; docId?: string; nonce: number }>({ tab: 'tasks', nonce: 0 })
  const [conflicts, setConflicts] = useState<{ id: string; local: Note; remote: Note }[]>([])
  const [dockRequest, setDockRequest] = useState<{ panel: 'assistant' | 'chat'; nonce: number } | null>(null)
  const [notesOpen, setNotesOpen] = useState(true)
  const [notesWidth, setNotesWidth] = useState(320)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    if (!notesOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (target.closest('.side-panel') || target.closest('.side-toggle') || target.closest('[data-side-toggle]')) return
      setNotesOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [notesOpen])
  const syncedOnce = useRef(false)
  const notesRef = useRef(notes)
  useEffect(() => {
    notesRef.current = notes
  }, [notes])

  useEffect(() => {
    try {
      localStorage.setItem(BOARD_KEY, JSON.stringify(board))
    } catch {
      /* ignore */
    }
  }, [board])

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeId) ?? notes[0],
    [notes, activeId],
  )

  // Initial sync: pull notes from the file-backed server when reachable.
  useEffect(() => {
    let cancelled = false
    fetchNotes()
      .then((remote) => {
        if (cancelled || !remote.length) return
        const normalized = remote.map(normalizeNote)
        setNotes(normalized)
        setActiveId((prev) => (normalized.some((n) => n.id === prev) ? prev : normalized[0].id))
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
        } catch {
          /* ignore */
        }
        setSyncStatus('synced')
        syncedOnce.current = true
      })
      .catch(() => setSyncStatus('offline'))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const check = async () => {
      if (!syncedOnce.current) return
      try {
        const remote = (await fetchNotes()).map(normalizeNote)
        const next: { id: string; local: Note; remote: Note }[] = []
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
    const t = setInterval(check, 15000)
    const onVis = () => {
      if (document.visibilityState === 'visible') void check()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', check)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', check)
    }
  }, [])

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

  const persist = (next: Note[]) => {
    setNotes(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // storage full or unavailable — keep in-memory state
    }
  }

  const markSynced = (id: string, saved: Note) => {
    setNotes((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, updatedAt: saved.updatedAt, rev: saved.rev } : n))
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const updateNote = (id: string, patch: Partial<Note>) => {
    const next = notesRef.current.map((n) => (n.id === id ? { ...n, ...patch } : n))
    persist(next)
    const updated = next.find((n) => n.id === id)
    if (updated) {
      if (patch.contentHtml !== undefined) recordNoteOp(id, 'content', patch.contentHtml)
      if (patch.title !== undefined) recordNoteOp(id, 'title', patch.title)
      if (patch.contentHtml !== undefined || patch.title !== undefined) {
        pushNoteVersion(id, updated.title, updated.contentHtml, updated.rev)
      }
      if (syncStatus !== 'offline') {
        saveNoteRemote(updated)
          .then((saved) => markSynced(id, saved))
          .catch(() => {
            setSyncStatus('offline')
            queueRemoteSave(updated)
          })
      } else {
        queueRemoteSave(updated)
      }
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSwitchOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const handleNewNote = (templateId?: string) => {
    const tpl = NOTE_TEMPLATES.find((t) => t.id === templateId) ?? NOTE_TEMPLATES[0]
    const id = `note-${Date.now().toString(36)}`
    const note: Note = {
      id,
      title: tpl.title,
      icon: 'page',
      contentHtml: tpl.contentHtml.replaceAll('{{date}}', new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })),
    }
    persist([note, ...notesRef.current])
    setActiveId(id)
    if (syncStatus !== 'offline') {
      saveNoteRemote(note)
        .then((saved) => markSynced(note.id, saved))
        .catch(() => {
          setSyncStatus('offline')
          queueRemoteSave(note)
        })
    }
  }

  const handleCreateNote = (title: string, contentHtml: string) => {
    const id = `note-${Date.now().toString(36)}`
    const note: Note = { id, title: title.trim() || 'AI note', icon: 'page', contentHtml: normalizeEditorHtml(contentHtml) }
    persist([note, ...notesRef.current])
    setActiveId(id)
    setView('notes')
    if (syncStatus !== 'offline') {
      saveNoteRemote(note)
        .then((saved) => markSynced(note.id, saved))
        .catch(() => {
          setSyncStatus('offline')
          queueRemoteSave(note)
        })
    }
  }

  const handleTogglePin = (id: string) =>
    persist(notesRef.current.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)))

  const handleDuplicateNote = (id: string) => {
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
    if (syncStatus !== 'offline') {
      saveNoteRemote(copy)
        .then((saved) => markSynced(copy.id, saved))
        .catch(() => {
          setSyncStatus('offline')
          queueRemoteSave(copy)
        })
    }
  }

  const handleDeleteNote = (id: string) => {
    const next = notesRef.current.filter((n) => n.id !== id)
    persist(next)
    if (activeId === id) setActiveId(next[0]?.id ?? '')
    if (syncStatus !== 'offline') {
      deleteNoteRemote(id)
        .then(() => setConflicts((cs) => cs.filter((c) => c.id !== id)))
        .catch(() => {
          setSyncStatus('offline')
          queueRemoteDelete(id)
        })
    }
  }

  const handleOpenTask = (id: string) => {
    setTaskJump(id)
    setTaskJumpNonce((n) => n + 1)
    setView('tasks')
  }

  const handleOpenDoc = (id: string) => {
    setBoardFocus((f) => ({ ...f, tab: 'documents', docId: id, nonce: f.nonce + 1 }))
    setView('tasks')
  }

  const handleOpenChat = () => {
    setBoardFocus((f) => ({ ...f, tab: 'chat', docId: undefined, nonce: f.nonce + 1 }))
    setView('tasks')
  }

  const openDockPanel = (panel: 'assistant' | 'chat') =>
    setDockRequest((r) => ({ panel, nonce: (r?.nonce ?? 0) + 1 }))

  const startSideResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = notesWidth
    const move = (ev: PointerEvent) => {
      setNotesWidth(Math.min(560, Math.max(260, startWidth + ev.clientX - startX)))
    }
    const up = () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
  }

  const keepLocalConflict = () => {
    const c = conflicts[0]
    if (!c) return
    saveNoteRemote(c.local)
      .then((saved) => {
        markSynced(c.id, saved)
        setConflicts((cs) => cs.filter((x) => x.id !== c.id))
      })
      .catch(() => {
        setSyncStatus('offline')
        queueRemoteSave(c.local)
      })
  }

  const useRemoteConflict = () => {
    const c = conflicts[0]
    if (!c) return
    const merged: Note = { ...c.remote, pinned: c.local.pinned, icon: c.local.icon }
    const next = notesRef.current.map((n) => (n.id === c.id ? merged : n))
    persist(next)
    setConflicts((cs) => cs.filter((x) => x.id !== c.id))
    if (syncStatus !== 'offline') {
      saveNoteRemote(merged).catch(() => {
        setSyncStatus('offline')
        queueRemoteSave(merged)
      })
    }
  }

  return (
    <div className="app">
      <SidePanel
        active={view}
        notes={notes}
        activeNoteId={activeNote?.id ?? ''}
        open={notesOpen}
        widthStyle={{ '--notes-w': `${notesWidth}px` } as React.CSSProperties}
        onResizeStart={startSideResize}
        onNavigate={setView}
        onSearch={() => setSwitchOpen(true)}
        onAccount={() => setSettingsOpen(true)}
        onClose={() => setNotesOpen(false)}
        onSelectNote={setActiveId}
        onNewNote={handleNewNote}
        onTogglePin={handleTogglePin}
        onDuplicate={handleDuplicateNote}
        onDelete={handleDeleteNote}
        onAskAI={() => openDockPanel('assistant')}
      />
      <div className="app-main">
        {view !== 'notes' && (
          <button type="button" className="side-toggle" onClick={() => setNotesOpen((v) => !v)} aria-label="Toggle pages">
            <PanelLeft size={18} />
          </button>
        )}
        {view === 'tasks' ? (
          <TasksBoard
            board={board}
            onBoardChange={setBoard}
            focusTaskId={taskJump}
            focusTaskNonce={taskJumpNonce}
            focusTab={boardFocus.tab}
            focusTabNonce={boardFocus.nonce}
            focusDocId={boardFocus.docId}
          />
        ) : view === 'notes' ? (
          activeNote ? (
              <Editor
                key={activeNote.id}
                note={activeNote}
                room={ROOM}
                onTitleChange={(title) => updateNote(activeNote.id, { title })}
                onContentChange={(contentHtml) => updateNote(activeNote.id, { contentHtml })}
                onOpenAssistant={() => openDockPanel('assistant')}
                onOpenDiscussion={() => openDockPanel('chat')}
                onToggleNotes={() => setNotesOpen((v) => !v)}
              />
          ) : null
        ) : view === 'ai' ? (
          <AIPage notes={notes} />
        ) : view === 'home' ? (
          <AgendaView board={board} onBoardChange={setBoard} onOpenBoard={() => setView('tasks')} />
        ) : view === 'projects' ? (
          <ProjectsView board={board} onNavigate={setView} />
        ) : view === 'reports' ? (
          <ReportsView board={board} />
        ) : view === 'maps' ? (
          <MindMapView />
        ) : view === 'trash' ? (
          <TrashView board={board} onBoardChange={setBoard} />
        ) : (
          <PlaceholderView view={view} />
        )}
      </div>
      <QuickSwitch
        open={switchOpen}
        notes={notes}
        board={board}
        onClose={() => setSwitchOpen(false)}
        onSelectNote={(id) => {
          setActiveId(id)
          setView('notes')
        }}
        onSelectTask={(id) => {
          setTaskJump(id)
          setTaskJumpNonce((n) => n + 1)
          setView('tasks')
        }}
        onSelectDoc={handleOpenDoc}
        onSelectChat={handleOpenChat}
      />
      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        room={ROOM}
        noteCount={notes.length}
        syncStatus={syncStatus}
        onOpenAssistant={() => openDockPanel('assistant')}
      />
      <RightDock
        view={view}
        notes={notes}
        activeNote={activeNote ?? null}
        board={board}
        syncStatus={syncStatus}
        onNavigate={setView}
        onUpdateNote={updateNote}
        onTogglePin={handleTogglePin}
        onOpenTask={handleOpenTask}
        onQuickSwitch={() => setSwitchOpen(true)}
        onCreateNote={handleCreateNote}
        openPanelRequest={dockRequest}
      />
      {conflicts.length > 0 && view === 'notes' && (
        <div className="sync-conflict" role="alert">
          <div>
            <strong>Sync conflict</strong>
            <span>{conflicts[0].local.title || 'Untitled'} has newer local and remote edits.</span>
          </div>
          <div className="sync-conflict__actions">
            <button type="button" onClick={keepLocalConflict}>Keep local</button>
            <button type="button" onClick={useRemoteConflict}>Use remote</button>
          </div>
        </div>
      )}
      {syncStatus !== 'synced' && view === 'notes' && (
        <div className={`sync-badge sync-badge--${syncStatus}`} role="status">
          {syncStatus === 'offline' ? 'Local only' : 'Connecting…'}
        </div>
      )}
    </div>
  )
}

function PlaceholderView({ view }: { view: RailView }) {
  const label = view === 'home' ? 'Home' : view === 'projects' ? 'Projects' : view === 'reports' ? 'Reports' : 'Mind Maps'
  return (
    <div className="placeholder-view">
      <h1>{label}</h1>
      <p>This view is a placeholder — the Notes and Tasks views are wired up.</p>
    </div>
  )
}
