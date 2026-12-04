import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  FileText,
  FolderKanban,
  Home,
  CalendarDays,
  CheckCircle2,
  History,
  Info,
  ListChecks,
  Search,
  Settings,
  Share2,
  Trash2,
  MessageSquare,
  MoreHorizontal,
  Sparkles,
  Users,
} from 'lucide-react'
import ChatPanel from './ChatPanel'
import AIPanel from './AIPanel'
import type { RailView } from './SidebarRail'
import type { Note } from '../data/notes'
import type { BoardState, TaskItem } from '../data/tasks'
import { SECTION_COLORS } from '../data/tasks'
import { listPresenceAll, presenceSelfId, syncRemotePresence, type PresencePeer } from '../services/presence'
import { loadAIEngine } from '../services/ai'
import { storeGet, storeSet } from '../services/localStore'

export type DockPanelId = 'assistant' | 'chat' | 'tasks' | 'activity' | 'info' | 'more'

interface Props {
  view: RailView
  notes: Note[]
  activeNote: Note | null
  board: BoardState
  syncStatus: 'local' | 'synced' | 'offline'
  onNavigate: (view: RailView) => void
  onUpdateNote: (id: string, patch: Partial<Note>) => void
  onTogglePin: (id: string) => void
  onOpenTask: (id: string) => void
  onQuickSwitch: () => void
  onCreateNote: (title: string, contentHtml: string) => void
  openPanelRequest?: { panel: DockPanelId; nonce: number } | null
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function dueLabel(date?: string): string {
  if (!date) return ''
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const due = new Date(`${date}T00:00:00`)
  const diff = Math.round((due.getTime() - today.getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff < 0) return `${Math.abs(diff)}d overdue`
  if (diff <= 7) return `In ${diff}d`
  return due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function PanelShell({ children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="dock-panel-shell">
      <div className="dock-panel-body">{children}</div>
    </div>
  )
}

export default function RightDock({
  view,
  notes,
  activeNote,
  board,
  syncStatus,
  onNavigate,
  onUpdateNote,
  onTogglePin,
  onOpenTask,
  onQuickSwitch,
  onCreateNote,
  openPanelRequest,
}: Props) {
  const [openPanel, setOpenPanel] = useState<DockPanelId | null>(null)
  const [presencePeers, setPresencePeers] = useState<PresencePeer[]>([])
  const [aiEngine, setAiEngine] = useState<{ provider?: string; model?: string }>({})
  const [dockWidth, setDockWidth] = useState(() => {
    try {
      const saved = Number(storeGet('meister-dock-width'))
      if (saved >= 300 && saved <= 760) return saved
    } catch {
      /* ignore */
    }
    return 570
  })
  const panelRef = useRef<HTMLDivElement>(null)

  const startDockResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!openPanel) return
    e.preventDefault()
    const panel = panelRef.current
    const startWidth = panel?.getBoundingClientRect().width ?? dockWidth
    const startX = e.clientX
    const maxWidth = Math.max(300, window.innerWidth - 150)
    const move = (ev: PointerEvent) => {
      const next = Math.min(maxWidth, Math.max(300, startWidth + (startX - ev.clientX)))
      setDockWidth(next)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      try {
        const width = panelRef.current?.getBoundingClientRect().width
        if (width) storeSet('meister-dock-width', String(Math.round(width)))
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  useEffect(() => {
    try {
      const eng = loadAIEngine()
      if (eng.provider || eng.model) setAiEngine(eng)
    } catch {
      /* ignore */
    }
  }, [openPanel])

  useEffect(() => {
    if (openPanelRequest) setOpenPanel(openPanelRequest.panel)
  }, [openPanelRequest])

  useEffect(() => {
    if (openPanel !== 'info' && openPanel !== 'activity') {
      setPresencePeers([])
      return
    }
    const refresh = () => {
      void syncRemotePresence().finally(() => {
        setPresencePeers(listPresenceAll().filter((p) => p.clientId !== presenceSelfId()))
      })
    }
    refresh()
    const t = window.setInterval(refresh, 2000)
    return () => window.clearInterval(t)
  }, [openPanel])

  useEffect(() => {
    if (!openPanel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPanel(null)
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('.dock-panel') || target?.closest('.dock-rail')) return
      setOpenPanel(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [openPanel])

  const openTasks = useMemo(
    () =>
      board.tasks
        .filter((t) => !t.done && !t.trashed)
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.title.localeCompare(b.title)),
    [board.tasks],
  )
  const doneCount = board.tasks.filter((t) => t.done && !t.trashed).length
  const activeText = activeNote ? stripHtml(activeNote.contentHtml) : ''
  const activeWords = activeText ? activeText.split(/\s+/).filter(Boolean).length : 0

  const toggle = (id: DockPanelId) => setOpenPanel((p) => (p === id ? null : id))
  const go = (next: RailView) => {
    setOpenPanel(null)
    onNavigate(next)
  }
  const openTask = (id: string) => {
    setOpenPanel(null)
    onOpenTask(id)
  }

  const handleInsertAI = (html: string) => {
    if (!activeNote) return
    onUpdateNote(activeNote.id, { contentHtml: `${activeNote.contentHtml}${html}` })
  }

  const railButtons: { id: DockPanelId; label: string; icon: React.ReactNode; primary?: boolean; topRule?: boolean }[] = [
    { id: 'assistant', label: 'Assistant', icon: <Sparkles size={22} strokeWidth={1.8} />, primary: true },
    { id: 'chat', label: 'Chat', icon: <MessageSquare size={22} strokeWidth={1.8} />, topRule: true },
    { id: 'tasks', label: 'Tasks', icon: <ListChecks size={22} strokeWidth={1.8} /> },
    { id: 'activity', label: 'Activity', icon: <History size={22} strokeWidth={1.8} /> },
    { id: 'info', label: 'Info', icon: <Info size={22} strokeWidth={1.8} /> },
  ]

  return (
    <div className="right-dock">
      <div ref={panelRef} className={`dock-panel${openPanel ? ' dock-panel--open' : ''}`} style={{ width: dockWidth }} aria-hidden={!openPanel}>
        <div className="dock-resize" onPointerDown={startDockResize} aria-hidden />
        {openPanel === 'assistant' && (
          <PanelShell title="Assistant" subtitle={view === 'notes' ? activeNote?.title ?? 'Workspace' : 'Workspace'}>
            <AIPanel
              noteId={view === 'notes' ? activeNote?.id : undefined}
              context={view === 'notes' && activeNote ? { title: activeNote.title || 'Untitled', content: activeText, instructions: activeNote.instructions } : null}
              currentHtml={view === 'notes' && activeNote ? activeNote.contentHtml : ''}
              onInsert={handleInsertAI}
              onReplace={(html) => activeNote && onUpdateNote(activeNote.id, { contentHtml: html })}
              onCreateNote={onCreateNote}
              onOpenFullPage={() => {
                setOpenPanel(null)
                onNavigate('ai')
              }}
            />
          </PanelShell>
        )}

        {openPanel === 'chat' && (
          <div className="dock-panel-fill">
            <ChatPanel />
          </div>
        )}

        {openPanel === 'tasks' && (
          <PanelShell title="Tasks" subtitle={`${openTasks.length} open · ${doneCount} done`}>
            <div className="dock-list">
              {openTasks.slice(0, 12).map((task) => {
                const sec = board.sections.find((s) => s.id === task.sectionId)
                const due = dueLabel(task.dueDate)
                return (
                  <button key={task.id} type="button" className="dock-task" onClick={() => openTask(task.id)}>
                    <span className="dock-task__check" />
                    <span className="dock-task__main">
                      <strong>{task.title}</strong>
                      <small>
                        {sec?.title ?? 'Task'}
                        {due ? ` · ${due}` : ''}
                        {task.priority ? ` · ${task.priority}` : ''}
                      </small>
                    </span>
                  </button>
                )
              })}
              {!openTasks.length && <p className="dock-empty">No open tasks — nice.</p>}
            </div>
            <button type="button" className="dock-wide-btn" onClick={() => go('tasks')}>
              Open full board <ArrowUpRight size={15} />
            </button>
          </PanelShell>
        )}

        {openPanel === 'activity' && (
          <PanelShell title="Activity" subtitle="Workspace pulse">
            <div className="dock-list">
              <div className="dock-activity">
                <CheckCircle2 size={17} />
                <span><strong>{doneCount}</strong> completed tasks</span>
              </div>
              <div className="dock-activity">
                <ListChecks size={17} />
                <span><strong>{openTasks.length}</strong> open tasks</span>
              </div>
              <div className="dock-activity">
                <FileText size={17} />
                <span><strong>{notes.length}</strong> notes in workspace</span>
              </div>
              <div className="dock-activity">
                <Users size={17} />
                <span><strong>{presencePeers.length}</strong> live collaborator{presencePeers.length === 1 ? '' : 's'}</span>
              </div>
              <div className="dock-activity">
                <CalendarDays size={17} />
                <span><strong>{openTasks.filter((t) => t.dueDate && dueLabel(t.dueDate).includes('Today')).length}</strong> due today</span>
              </div>
            </div>
            <div className="dock-section-label">Upcoming</div>
            <div className="dock-list">
              {openTasks.filter((t) => t.dueDate).slice(0, 6).map((task: TaskItem) => (
                <button key={task.id} type="button" className="dock-task" onClick={() => openTask(task.id)}>
                  <span className="dock-task__dot" style={{ background: SECTION_COLORS[board.sections.find((s) => s.id === task.sectionId)?.color ?? 'gray'].bar }} />
                  <span className="dock-task__main">
                    <strong>{task.title}</strong>
                    <small>{dueLabel(task.dueDate)}</small>
                  </span>
                </button>
              ))}
            </div>
          </PanelShell>
        )}

        {openPanel === 'info' && (
          <PanelShell title="Info" subtitle={view === 'notes' ? 'Current note' : 'Workspace'}>
            {view === 'notes' && activeNote ? (
              <div className="dock-info">
                <div><span>Title</span><strong>{activeNote.title || 'Untitled'}</strong></div>
                <div><span>Status</span><strong>{activeNote.pinned ? 'Pinned' : 'Active'}</strong></div>
                <div><span>Words</span><strong>{activeWords}</strong></div>
                <div><span>Characters</span><strong>{activeNote.contentHtml.length}</strong></div>
                <div><span>Storage</span><strong>{syncStatus === 'synced' ? 'Synced locally' : syncStatus === 'offline' ? 'Local only' : 'Connecting'}</strong></div>
                <div><span>Live now</span><strong>{presencePeers.length ? `${presencePeers.length + 1} editing` : 'Just you'}</strong></div>
              </div>
            ) : (
              <div className="dock-info">
                <div><span>View</span><strong className="dock-capitalize">{view}</strong></div>
                <div><span>Open tasks</span><strong>{openTasks.length}</strong></div>
                <div><span>Done tasks</span><strong>{doneCount}</strong></div>
                <div><span>Notes</span><strong>{notes.length}</strong></div>
                <div><span>Live now</span><strong>{presencePeers.length ? `${presencePeers.length + 1} online` : 'Just you'}</strong></div>
                <div><span>Storage</span><strong>{syncStatus === 'synced' ? 'Synced locally' : syncStatus === 'offline' ? 'Local only' : 'Connecting'}</strong></div>
              </div>
            )}
            {presencePeers.length > 0 && (
              <div className="dock-presence">
                {presencePeers.slice(0, 6).map((p) => (
                  <span
                    key={p.clientId}
                    className="dock-presence__chip"
                    title={`${p.name || p.label || p.clientId} — editing ${p.noteId}`}
                    style={p.color ? { background: p.color } : undefined}
                  >
                    {(p.name || p.label || p.clientId).slice(0, 2).toUpperCase()}
                  </span>
                ))}
              </div>
            )}
            {view === 'notes' && activeNote && (
              <button type="button" className="dock-wide-btn" onClick={() => onTogglePin(activeNote.id)}>
                {activeNote.pinned ? 'Unpin note' : 'Pin note'}
              </button>
            )}
          </PanelShell>
        )}

        {openPanel === 'more' && (
          <PanelShell title="More" subtitle="Quick navigation">
            <div className="dock-shortcuts">
              <button type="button" className="dock-shortcut--settings" onClick={() => { setOpenPanel(null); onNavigate('settings') }}>
                <Settings size={17} /> Settings
              </button>
              {([
                ['home', 'Home', Home],
                ['projects', 'Projects', FolderKanban],
                ['tasks', 'Tasks', ListChecks],
                ['reports', 'Reports', BarChart3],
                ['ai', 'AI', Sparkles],
                ['notes', 'Notes', FileText],
                ['maps', 'Mind Maps', Share2],
                ['trash', 'Trash', Trash2],
              ] as [RailView, string, typeof Home][]).map(([id, label, Icon]) => (
                <button key={id} type="button" className={view === id ? 'is-active' : ''} onClick={() => go(id)}>
                  <Icon size={17} /> {label}
                </button>
              ))}
              <button type="button" onClick={() => { setOpenPanel(null); onQuickSwitch() }}>
                <Search size={17} /> Quick switch
              </button>
            </div>
          </PanelShell>
        )}
      </div>

      <aside className="dock-rail" aria-label="Context dock">
        <div className="dock-rail__group">
          {railButtons.map(({ id, label, icon, primary, topRule }) => (
            <button
              key={id}
              type="button"
              className={`dock-btn${primary ? ' dock-btn--assistant' : ''}${topRule ? ' dock-btn--top-rule' : ''}${openPanel === id ? ' dock-btn--active' : ''}`}
              title={label}
              aria-label={label}
              aria-expanded={openPanel === id}
              onClick={() => toggle(id)}
            >
              {icon}
              <span className="dock-btn__label">{label}</span>
              {primary && aiEngine.provider && <span className="dock-btn__sublabel">{aiEngine.provider}</span>}
              {primary && aiEngine.model && <span className="dock-btn__sublabel">{aiEngine.model}</span>}
            </button>
          ))}
        </div>
        <div className="dock-rail__group dock-rail__group--bottom">
          <button
            type="button"
            className={`dock-btn${openPanel === 'more' ? ' dock-btn--active' : ''}`}
            title="More"
            aria-label="More"
            aria-expanded={openPanel === 'more'}
            onClick={() => toggle('more')}
          >
            <MoreHorizontal size={22} strokeWidth={1.8} />
            <span className="dock-btn__label">More</span>
          </button>
        </div>
      </aside>
    </div>
  )
}
