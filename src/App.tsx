import { useEffect, useState } from 'react'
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
import SettingsView from './components/views/SettingsView'
import AIPage from './components/AIPage'
import RightDock from './components/RightDock'
import { useNotes, ROOM } from './hooks/useNotes'
import { useBoard } from './hooks/useBoard'
import { warmAIProviders } from './services/ai'

export default function App() {
  const [view, setView] = useState<RailView>('notes')
  const [board, setBoard] = useBoard()
  const {
    notes,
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
  } = useNotes()
  const [switchOpen, setSwitchOpen] = useState(false)
  const [taskJump, setTaskJump] = useState<string | null>(null)
  const [taskJumpNonce, setTaskJumpNonce] = useState(0)
  const [boardFocus, setBoardFocus] = useState<{ tab: 'tasks' | 'documents' | 'chat'; docId?: string; nonce: number }>({ tab: 'tasks', nonce: 0 })
  const [dockRequest, setDockRequest] = useState<{ panel: 'assistant' | 'chat'; nonce: number } | null>(null)
  const [notesOpen, setNotesOpen] = useState(true)
  const [notesWidth, setNotesWidth] = useState(320)
  const [settingsOpen, setSettingsOpen] = useState(false)

  // Warm the AI provider cache in the background so panels open instantly.
  useEffect(() => {
    warmAIProviders()
  }, [])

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
            notes={notes}
            onOpenNote={(id) => {
              setActiveId(id)
              setView('notes')
            }}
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
                allNotes={notes}
                onSelectNote={(id) => {
                  setActiveId(id)
                  setView('notes')
                }}
                onOpenTask={handleOpenTask}
                onImportNotes={(items) => {
                  for (const item of items) handleCreateNote(item.title, item.contentHtml)
                }}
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
          <TrashView board={board} onBoardChange={setBoard} onNotesChanged={() => void reloadNotes()} />
        ) : view === 'settings' ? (
          <SettingsView
            noteCount={notes.length}
            syncStatus={syncStatus}
            onOpenAssistant={() => openDockPanel('assistant')}
            onQuickSwitch={() => setSwitchOpen(true)}
          />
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
            <span>{conflicts[0]!.local.title || 'Untitled'} has newer local and remote edits.</span>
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
