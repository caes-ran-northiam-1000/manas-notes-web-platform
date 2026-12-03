import { useEffect, useMemo, useRef, useState } from 'react'
import {
  PanelLeft,
  ArrowLeft,
  FolderKanban,
  Share2,
  Search,
  ListTodo,
  ChevronDown,
  Filter,
  BarChart3,
  Plus,
  MoreHorizontal,
  Lightbulb,
  Waves,
  CheckCircle2,
  Star,
  Flag,
  Zap,
  X,
  Check,
  Users,
  SquarePlus,
  CalendarDays,
  List as ListIcon,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import DocsPanel from './DocsPanel'
import ChatPanel from './ChatPanel'
import TaskDrawer from './TaskDrawer'
import TaskAIComposer from './TaskAIComposer'
import { celebrate } from '../utils/confetti'
import {
  COLOR_ORDER,
  SECTION_COLORS,
  type BoardState,
  type SectionIcon,
  type TaskItem,
} from '../data/tasks'

const SECTION_ICONS: Record<SectionIcon, typeof Lightbulb> = {
  bulb: Lightbulb,
  wave: Waves,
  check: CheckCircle2,
  star: Star,
  flag: Flag,
  bolt: Zap,
}

const uid = () => `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

/* ---------- projects sidebar ---------- */

function ProjectsPanel({ onHide }: { onHide: () => void }) {
  const [query, setQuery] = useState('')
  return (
    <aside className="projects-panel">
      <div className="projects-head">
        <span className="projects-title">Projects</span>
        <button type="button" className="projects-icon-btn" aria-label="More">
          <MoreHorizontal size={16} />
        </button>
        <button type="button" className="projects-icon-btn" aria-label="New project">
          <SquarePlus size={16} />
        </button>
        <button type="button" className="projects-icon-btn" aria-label="Hide sidebar" onClick={onHide}>
          <PanelLeft size={16} />
        </button>
      </div>
      <div className="projects-search">
        <Search size={16} />
        <input
          placeholder="Filter projects"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="projects-scroll">
        <div className="projects-group">My Projects</div>
        <button type="button" className="project-item project-item--active">
          <span className="project-avatar">
            <Users size={14} />
          </span>
          <span className="project-name">Northiam&apos;s Team&apos;s Project</span>
        </button>
      </div>
    </aside>
  )
}

/* ---------- task card ---------- */

interface TaskCardProps {
  task: TaskItem
  onToggle: (id: string) => void
  onDelete: (id: string) => void
  onOpen: (id: string) => void
  onPin?: (id: string) => void
}

function TaskCard({ task, onToggle, onDelete, onOpen, onPin }: TaskCardProps) {
  return (
    <div
      className={`task-card${task.done ? ' task-card--done' : ''}`}
      draggable
      onClick={() => onOpen(task.id)}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task-id', task.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
    >
      <button
        type="button"
        className={`task-check${task.done ? ' task-check--done' : ''}`}
        aria-label={task.done ? 'Mark as not done' : 'Mark as done'}
        onClick={(e) => {
          e.stopPropagation()
          onToggle(task.id)
        }}
      >
        {task.done && <Check size={12} strokeWidth={3} />}
      </button>
      <div className="task-card__body">
        <span className="task-title">{task.title}</span>
        {task.tag && <span className="task-tag">{task.tag}</span>}
      </div>
      {task.assignee && <span className="task-avatar">{task.assignee}</span>}
      {onPin && (
        <button
          type="button"
          className={`task-card__pin${task.pinId ? ' task-card__pin--on' : ''}`}
          aria-label={task.pinId ? 'Unpin' : 'Pin to Focus'}
          onClick={(e) => {
            e.stopPropagation()
            onPin(task.id)
          }}
        >
          <Star size={13} fill={task.pinId ? 'currentColor' : 'none'} />
        </button>
      )}
      <button
        type="button"
        className="task-delete"
        aria-label="Delete task"
        onClick={(e) => {
          e.stopPropagation()
          onDelete(task.id)
        }}
      >
        <X size={14} />
      </button>
    </div>
  )
}

/* ---------- board ---------- */

interface TasksBoardProps {
  board: BoardState
  onBoardChange: React.Dispatch<React.SetStateAction<BoardState>>
  focusTaskId?: string | null
  focusTaskNonce?: number
  focusTab?: 'tasks' | 'documents' | 'chat'
  focusTabNonce?: number
  focusDocId?: string
}

export default function TasksBoard({ board, onBoardChange, focusTaskId, focusTaskNonce = 0, focusTab, focusTabNonce = 0, focusDocId }: TasksBoardProps) {
  const [panelOpen, setPanelOpen] = useState(true)
  const [tab, setTab] = useState<'tasks' | 'documents' | 'chat'>('tasks')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [addingTo, setAddingTo] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [dropSection, setDropSection] = useState<string | null>(null)
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const [boardView, setBoardView] = useState<'board' | 'list' | 'calendar'>('board')
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const dragId = useRef<string | null>(null)
  const addInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (addingTo) addInputRef.current?.focus()
  }, [addingTo])

  useEffect(() => {
    if (focusTaskId) setOpenTaskId(focusTaskId)
  }, [focusTaskId, focusTaskNonce])

  useEffect(() => {
    if (focusTab) setTab(focusTab)
  }, [focusTab, focusTabNonce])

  const tasksBySection = useMemo(() => {
    const q = query.trim().toLowerCase()
    const map = new Map<string, TaskItem[]>()
    for (const t of board.tasks) {
      if (t.trashed) continue
      if (q && !t.title.toLowerCase().includes(q)) continue
      const list = map.get(t.sectionId) ?? []
      list.push(t)
      map.set(t.sectionId, list)
    }
    return map
  }, [board.tasks, query])

  const openCount = board.tasks.filter((t) => !t.done && !t.trashed).length

  const update = (fn: (b: BoardState) => BoardState) => onBoardChange((b) => fn(b))

  const addTask = (sectionId: string) => {
    const title = newTitle.trim()
    if (!title) {
      setAddingTo(null)
      return
    }
    update((b) => ({
      ...b,
      tasks: [...b.tasks, { id: uid(), title, sectionId, createdAt: Date.now(), updatedAt: Date.now() }],
    }))
    setNewTitle('')
    setAddingTo(null)
  }

  const toggleTask = (id: string) => {
    const wasDone = board.tasks.find((t) => t.id === id)?.done
    if (!wasDone) celebrate()
    update((b) => ({
      ...b,
      tasks: b.tasks.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: !t.done ? Date.now() : undefined, updatedAt: Date.now() } : t)),
    }))
  }

  const deleteTask = (id: string) =>
    update((b) => ({
      ...b,
      tasks: b.tasks.map((t) =>
        t.id === id ? { ...t, trashed: true, trashedAt: Date.now(), done: false, doneAt: undefined, updatedAt: Date.now() } : t,
      ),
    }))

  const quickPin = (id: string) =>
    patchTask(id, { pinId: board.tasks.find((t) => t.id === id)?.pinId ? undefined : 'focus' })

  const patchTask = (id: string, patch: Partial<TaskItem>) => {
    if (patch.done === true && !board.tasks.find((t) => t.id === id)?.done) celebrate()
    update((b) => ({
      ...b,
      tasks: b.tasks.map((t) => {
        if (t.id !== id) return t
        const next = { ...t, ...patch, updatedAt: Date.now() }
        if ('done' in patch) next.doneAt = patch.done ? Date.now() : undefined
        return next
      }),
    }))
  }

  const moveTask = (taskId: string, sectionId: string) => {
    update((b) => ({
      ...b,
      tasks: b.tasks.map((t) => (t.id === taskId ? { ...t, sectionId, updatedAt: Date.now() } : t)),
    }))
  }

  const addSection = () => {
    const color = COLOR_ORDER[board.sections.length % COLOR_ORDER.length]
    const icons: SectionIcon[] = ['bulb', 'wave', 'check', 'star', 'flag', 'bolt']
    const icon = icons[board.sections.length % icons.length]
    const id = `s-${Date.now().toString(36)}`
    update((b) => ({
      ...b,
      sections: [...b.sections, { id, title: 'New Section', color, icon }],
    }))
  }

  const renameSection = (id: string, title: string) =>
    update((b) => ({
      ...b,
      sections: b.sections.map((s) => (s.id === id ? { ...s, title } : s)),
    }))

  const deleteSection = (id: string) =>
    update((b) => ({
      sections: b.sections.filter((s) => s.id !== id),
      tasks: b.tasks.filter((t) => t.sectionId !== id),
    }))

  const startAdd = (sectionId: string) => {
    setAddingTo(sectionId)
    setNewTitle('')
  }

  return (
    <div className="tasks-view">
      {panelOpen && <ProjectsPanel onHide={() => setPanelOpen(false)} />}

      <div className="board-area">
        {/* header */}
        <div className="board-header">
          <div className="board-header__left">
            {!panelOpen && (
              <button
                type="button"
                className="board-icon-btn"
                aria-label="Show sidebar"
                onClick={() => setPanelOpen(true)}
              >
                <PanelLeft size={20} />
              </button>
            )}
            <button type="button" className="board-icon-btn" aria-label="Back to projects">
              <ArrowLeft size={20} />
            </button>
            <span className="board-project-icon">
              <FolderKanban size={14} />
            </span>
            <input
              className="board-project-name"
              defaultValue="Northiam's Team's Project"
              aria-label="Project name"
            />
          </div>

          <div className="board-tabs" role="tablist">
            {(['tasks', 'documents', 'chat'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={`board-tab${tab === t ? ' board-tab--active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          <button type="button" className="board-share" aria-label="Share project">
            <Share2 size={16} />
          </button>
        </div>

        {tab === 'documents' ? (
          <DocsPanel board={board} onBoardChange={onBoardChange} focusDocId={focusDocId} />
        ) : tab === 'chat' ? (
          <ChatPanel />
        ) : (
          <>
            {/* toolbar */}
            <div className="board-toolbar">
              <span className="board-count">{openCount} open task{openCount === 1 ? '' : 's'}</span>
              <div className="board-toolbar__right">
                {searchOpen && (
                  <input
                    className="board-search"
                    placeholder="Search tasks"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoFocus
                  />
                )}
                <button
                  type="button"
                  className="board-icon-btn"
                  aria-label="Search tasks"
                  onClick={() => {
                    setSearchOpen((v) => !v)
                    if (searchOpen) setQuery('')
                  }}
                >
                  <Search size={20} />
                </button>
                <div className="board-col__menu-wrap">
                  <button
                    type="button"
                    className="board-view-btn"
                    onClick={() => setViewMenuOpen((v) => !v)}
                  >
                    {boardView === 'board' ? <ListTodo size={18} /> : boardView === 'list' ? <ListIcon size={18} /> : <CalendarDays size={18} />}
                    <span>{boardView === 'board' ? 'Board' : boardView === 'list' ? 'List' : 'Calendar'}</span>
                    <ChevronDown size={14} />
                  </button>
                  {viewMenuOpen && (
                    <div className="board-menu" role="menu">
                      {([
                        ['board', 'Board', LayoutGrid],
                        ['list', 'List', ListIcon],
                        ['calendar', 'Calendar', CalendarDays],
                      ] as const).map(([v, label, Icon]) => (
                        <button
                          key={v}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setBoardView(v)
                            setViewMenuOpen(false)
                          }}
                        >
                          <Icon size={15} /> {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button type="button" className="board-icon-btn" aria-label="Filter tasks">
                  <Filter size={20} />
                </button>
                <button type="button" className="board-icon-btn" aria-label="Insights">
                  <BarChart3 size={20} />
                </button>
              </div>
            </div>

            {/* columns */}
            {boardView === 'board' ? (
            <div className="board-scroll">
              {board.sections.map((section) => {
                const Icon = SECTION_ICONS[section.icon]
                const color = SECTION_COLORS[section.color]
                const sectionTasks = tasksBySection.get(section.id) ?? []
                return (
                  <div
                    key={section.id}
                    className={`board-col${dropSection === section.id ? ' board-col--drop' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDropSection(section.id)
                    }}
                    onDragLeave={() => setDropSection((d) => (d === section.id ? null : d))}
                    onDrop={(e) => {
                      e.preventDefault()
                      const taskId = e.dataTransfer.getData('text/task-id') || dragId.current
                      if (taskId) moveTask(taskId, section.id)
                      setDropSection(null)
                      dragId.current = null
                    }}
                  >
                    <div className="board-col__bar" style={{ background: color.bar }}>
                      <span className="board-col__icon">
                        <Icon size={20} />
                      </span>
                      <input
                        className="board-col__title"
                        value={section.title}
                        onChange={(e) => renameSection(section.id, e.target.value)}
                        aria-label="Section name"
                      />
                      <span className="col-count">{sectionTasks.length}</span>
                      <button
                        type="button"
                        className="board-col__btn"
                        aria-label={`Add task to ${section.title}`}
                        onClick={() => startAdd(section.id)}
                      >
                        <Plus size={18} />
                      </button>
                      <div className="board-col__menu-wrap">
                        <button
                          type="button"
                          className="board-col__btn"
                          aria-label={`Section options for ${section.title}`}
                          onClick={() => setMenuFor(menuFor === section.id ? null : section.id)}
                        >
                          <MoreHorizontal size={18} />
                        </button>
                        {menuFor === section.id && (
                          <div className="board-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                deleteSection(section.id)
                                setMenuFor(null)
                              }}
                            >
                              Delete section
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="board-col__body" style={{ background: color.tint }}>
                      {sectionTasks.length === 0 && addingTo !== section.id && (
                        <div className="board-col__empty">
                          <span>Drag tasks here or create a new one.</span>
                          <button
                            type="button"
                            className="board-col__add"
                            aria-label="Add task"
                            onClick={() => startAdd(section.id)}
                          >
                            <Plus size={18} />
                          </button>
                        </div>
                      )}
                      {sectionTasks.map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          onToggle={toggleTask}
                          onDelete={deleteTask}
                          onOpen={setOpenTaskId}
                          onPin={quickPin}
                        />
                      ))}
                      {addingTo === section.id && (
                        <div className="task-add">
                          <input
                            ref={addInputRef}
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') addTask(section.id)
                              if (e.key === 'Escape') setAddingTo(null)
                            }}
                            placeholder="Task title…"
                            aria-label="New task title"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}

              <button type="button" className="board-add-section" onClick={addSection}>
                <Plus size={18} />
                <span>Add section</span>
              </button>
            </div>
            ) : boardView === 'list' ? (
              <TaskListView
                board={board}
                tasksBySection={tasksBySection}
                onToggle={toggleTask}
                onDelete={deleteTask}
                onOpen={setOpenTaskId}
              />
            ) : (
              <TaskCalendar board={board} onOpen={setOpenTaskId} />
            )}
            <TaskAIComposer board={board} onBoardChange={onBoardChange} />
          </>
        )}
        <TaskDrawer
          task={board.tasks.find((t) => t.id === openTaskId) ?? null}
          board={board}
          onClose={() => setOpenTaskId(null)}
          onChange={patchTask}
          onDelete={deleteTask}
        />
      </div>
    </div>
  )
}

interface ListViewProps {
  board: BoardState
  tasksBySection: Map<string, TaskItem[]>
  onToggle: (id: string) => void
  onDelete: (id: string) => void
  onOpen: (id: string) => void
}

function TaskListView({ board, tasksBySection, onToggle, onDelete, onOpen }: ListViewProps) {
  const anyTasks = board.sections.some((s) => (tasksBySection.get(s.id) ?? []).length > 0)
  return (
    <div className="board-list">
      {!anyTasks && <p className="board-col__empty">No tasks yet.</p>}
      {board.sections.map((sec) => {
        const tasks = tasksBySection.get(sec.id) ?? []
        if (!tasks.length) return null
        const color = SECTION_COLORS[sec.color]
        return (
          <section key={sec.id} className="list-group">
            <h3 className="list-group__title">
              <span className="sec-dot" style={{ background: color.bar }} />
              {sec.title}
              <span className="list-group__count">{tasks.length}</span>
            </h3>
            {tasks.map((t) => (
              <TaskCard key={t.id} task={t} onToggle={onToggle} onDelete={onDelete} onOpen={onOpen} />
            ))}
          </section>
        )
      })}
    </div>
  )
}

function TaskCalendar({ board, onOpen }: { board: BoardState; onOpen: (id: string) => void }) {
  const [offset, setOffset] = useState(0)
  const base = new Date()
  base.setDate(1)
  base.setMonth(base.getMonth() + offset)
  const y = base.getFullYear()
  const m = base.getMonth()
  const firstDow = base.getDay()
  const daysIn = new Date(y, m + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array<null>(firstDow).fill(null),
    ...Array.from({ length: daysIn }, (_, i) => i + 1),
  ]
  while (cells.length % 7) cells.push(null)

  const dueMap = new Map<number, TaskItem[]>()
  for (const t of board.tasks) {
    if (t.trashed || !t.dueDate) continue
    const [dy, dm, dd] = t.dueDate.split('-').map(Number)
    if (dy === y && dm - 1 === m) {
      const arr = dueMap.get(dd) ?? []
      arr.push(t)
      dueMap.set(dd, arr)
    }
  }
  const today = new Date()
  const label = base.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  return (
    <div className="cal-wrap">
      <div className="cal-nav">
        <button type="button" className="board-icon-btn" onClick={() => setOffset((o) => o - 1)} aria-label="Previous month">
          <ChevronLeft size={18} />
        </button>
        <strong className="cal-label">{label}</strong>
        <button type="button" className="board-icon-btn" onClick={() => setOffset((o) => o + 1)} aria-label="Next month">
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="cal-grid">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d} className="cal-dow">{d}</div>
        ))}
        {cells.map((day, i) => {
          const due = day ? dueMap.get(day) ?? [] : []
          const isToday = day === today.getDate() && m === today.getMonth() && y === today.getFullYear()
          return (
            <div key={i} className={`cal-cell${day ? '' : ' cal-cell--empty'}${isToday ? ' cal-cell--today' : ''}`}>
              {day && (
                <>
                  <span className="cal-day">{day}</span>
                  {due.slice(0, 3).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`cal-task${t.done ? ' cal-task--done' : ''}`}
                      style={{ borderLeftColor: (() => { const s = board.sections.find((x) => x.id === t.sectionId); return s ? SECTION_COLORS[s.color].bar : '#999' })() }}
                      onClick={() => onOpen(t.id)}
                    >
                      {t.title}
                    </button>
                  ))}
                  {due.length > 3 && <span className="cal-more">+{due.length - 3} more</span>}
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
