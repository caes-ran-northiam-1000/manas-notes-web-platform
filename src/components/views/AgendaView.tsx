import { useEffect, useMemo, useState } from 'react'
import { Flag, CheckSquare, ChevronDown } from 'lucide-react'
import { SECTION_COLORS, type BoardState, type TaskItem, type TaskSection } from '../../data/tasks'
import { celebrate } from '../../utils/confetti'
import { storeGet, storeSet } from '../../services/localStore'

interface Props {
  board: BoardState
  onBoardChange: React.Dispatch<React.SetStateAction<BoardState>>
  onOpenBoard: () => void
}

type GroupKey = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'nodate' | 'done'

const GROUPS: { key: GroupKey; label: string }[] = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'week', label: 'This week' },
  { key: 'later', label: 'Later' },
  { key: 'nodate', label: 'No date' },
  { key: 'done', label: 'Completed' },
]

const DAY = 86400000

function nextDueDate(due: string, repeat: NonNullable<TaskItem['repeat']>): string {
  const d = new Date(due + 'T00:00:00')
  if (repeat === 'daily') d.setDate(d.getDate() + 1)
  else if (repeat === 'weekdays') {
    do {
      d.setDate(d.getDate() + 1)
    } while (d.getDay() === 0 || d.getDay() === 6)
  } else if (repeat === 'weekly') d.setDate(d.getDate() + 7)
  else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1)
  return d.toISOString().slice(0, 10)
}

const REPEAT_LABEL: Record<NonNullable<TaskItem['repeat']>, string> = {
  daily: 'daily',
  weekdays: 'weekdays',
  weekly: 'weekly',
  monthly: 'monthly',
}

function dayStart(ts: number) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function groupOf(t: TaskItem, today: number): GroupKey {
  if (t.done) return 'done'
  if (!t.dueDate) return 'nodate'
  const due = dayStart(new Date(t.dueDate + 'T00:00:00').getTime())
  const diff = Math.round((due - today) / DAY)
  if (diff < 0) return 'overdue'
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  if (diff <= 7) return 'week'
  return 'later'
}

const PRIORITY: Record<string, { color: string; label: string }> = {
  high: { color: '#e5484d', label: 'High' },
  medium: { color: '#f5a524', label: 'Medium' },
  low: { color: '#8a8aab', label: 'Low' },
}

export default function AgendaView({ board, onBoardChange, onOpenBoard }: Props) {
  const [showDone, setShowDone] = useState(false)
  const [mineOnly, setMineOnly] = useState(false)
  const [activePins, setActivePins] = useState<Set<string>>(new Set())
  const today = dayStart(Date.now())
  const pins = board.pins ?? []
  const sectionById = useMemo(() => new Map(board.sections.map((s) => [s.id, s])), [board.sections])
  const pinById = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins])

  const togglePin = (id: string) =>
    setActivePins((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const grouped = useMemo(() => {
    const map = new Map<GroupKey, TaskItem[]>()
    for (const g of GROUPS) map.set(g.key, [])
    for (const t of board.tasks) {
      if (t.trashed) continue
      if (mineOnly && t.assignee !== 'NR') continue
      if (activePins.size && !(t.pinId && activePins.has(t.pinId))) continue
      map.get(groupOf(t, today))!.push(t)
    }
    return map
  }, [board.tasks, today, mineOnly, activePins])

  // Browser notifications for tasks due today/overdue (once per task per day).
  useEffect(() => {
    if (typeof Notification === 'undefined') return
    const due = board.tasks.filter((t) => {
      if (t.done || t.trashed || !t.dueDate) return false
      const g = groupOf(t, today)
      return g === 'overdue' || g === 'today'
    })
    if (!due.length) return
    const key = `meister-notified:${new Date().toISOString().slice(0, 10)}`
    let sent: string[] = []
    try {
      sent = JSON.parse(storeGet(key) ?? '[]')
    } catch {
      /* ignore */
    }
    const fresh = due.filter((t) => !sent.includes(t.id))
    if (!fresh.length) return
    if (Notification.permission === 'default') void Notification.requestPermission()
    if (Notification.permission !== 'granted') return
    for (const t of fresh.slice(0, 5)) {
      new Notification(t.dueDate! < new Date().toISOString().slice(0, 10) ? 'Task overdue' : 'Task due today', {
        body: t.title,
        tag: `task-${t.id}`,
      })
    }
    try {
      storeSet(key, JSON.stringify([...sent, ...fresh.map((t) => t.id)].slice(-200)))
    } catch {
      /* ignore */
    }
  }, [board.tasks, today])

  const toggle = (id: string) => {
    const task = board.tasks.find((t) => t.id === id)
    if (!task?.done) celebrate()
    onBoardChange((b: BoardState) => {
      const next = b.tasks.map((t: TaskItem) => {
        if (t.id !== id) return t
        const completing = !t.done
        // Recurring tasks spawn the next occurrence instead of staying done.
        if (completing && t.repeat && t.dueDate) {
          const spawned: TaskItem = {
            ...t,
            id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            dueDate: nextDueDate(t.dueDate, t.repeat),
            done: false,
            doneAt: undefined,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }
          return { ...t, done: true, doneAt: Date.now(), updatedAt: Date.now(), _spawn: spawned } as TaskItem & { _spawn?: TaskItem }
        }
        return { ...t, done: !t.done, doneAt: completing ? Date.now() : undefined, updatedAt: Date.now() }
      })
      const tasks: TaskItem[] = []
      for (const t of next) {
        const spawn = (t as TaskItem & { _spawn?: TaskItem })._spawn
        if (spawn) {
          const { _spawn, ...rest } = t as TaskItem & { _spawn?: TaskItem }
          void _spawn
          tasks.push(rest, spawn)
        } else {
          tasks.push(t)
        }
      }
      return { ...b, tasks }
    })
  }

  const toggleCheck = (taskId: string, itemId: string) =>
    onBoardChange((b: BoardState) => ({
      ...b,
      tasks: b.tasks.map((t) =>
        t.id === taskId
          ? { ...t, checklist: t.checklist?.map((c: { id: string; text: string; done: boolean }) => (c.id === itemId ? { ...c, done: !c.done } : c)) }
          : t,
      ),
    }))

  const openCount = board.tasks.filter((t) => !t.done && !t.trashed).length
  const hasTasks = board.tasks.some((t) => !t.trashed)

  const renderTask = (t: TaskItem) => {
    const sec: TaskSection | undefined = sectionById.get(t.sectionId)
    const pri = t.priority ? PRIORITY[t.priority] : null
    return (
      <div key={t.id} className={`agenda-task${t.done ? ' agenda-task--done' : ''}`}>
        <button
          type="button"
          className={`task-check${t.done ? ' task-check--done' : ''}`}
          onClick={() => toggle(t.id)}
          aria-label="Toggle done"
        >
          {t.done && <CheckSquare size={0} className="hidden" />}
        </button>
        <div className="agenda-task__main">
          <div className="agenda-task__row">
            {pri && <Flag size={13} style={{ color: pri.color }} aria-label={pri.label} />}
            <span className="agenda-task__title">{t.title}</span>
            {t.dueDate && (
              <span className={`agenda-due${groupOf(t, today) === 'overdue' && !t.done ? ' agenda-due--late' : ''}`}>
                {new Date(t.dueDate + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </span>
            )}
          </div>
          <div className="agenda-task__meta">
            {t.pinId && pinById.get(t.pinId) && (
              <span
                className="agenda-pin"
                style={{ background: `${pinById.get(t.pinId)!.color}22`, color: pinById.get(t.pinId)!.color }}
              >
                {pinById.get(t.pinId)!.isFocus ? '★' : '⚑'} {pinById.get(t.pinId)!.name}
              </span>
            )}
            {sec && (
              <span className="agenda-section">
                <i style={{ background: SECTION_COLORS[sec.color].bar }} />
                {sec.title}
              </span>
            )}
            {t.tag && <span className="task-tag">{t.tag}</span>}
            {t.repeat && <span className="task-tag task-tag--repeat">↻ {REPEAT_LABEL[t.repeat]}</span>}
            {t.assignee && <span className="task-avatar">{t.assignee}</span>}
            {t.checklist && t.checklist.length > 0 && (
              <span className="agenda-checklist-count">
                {t.checklist.filter((c: { id: string; text: string; done: boolean }) => c.done).length}/{t.checklist.length}
              </span>
            )}
          </div>
          {t.checklist && t.checklist.length > 0 && (
            <ul className="agenda-checklist">
              {t.checklist.map((c: { id: string; text: string; done: boolean }) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`mini-check${c.done ? ' mini-check--done' : ''}`}
                    onClick={() => toggleCheck(t.id, c.id)}
                  />
                  <span className={c.done ? 'agenda-check-done' : ''}>{c.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="view-page agenda-page">
      <header className="view-head">
        <div>
          <h1>Agenda</h1>
          <p className="view-sub">{openCount} open task{openCount === 1 ? '' : 's'} across your projects.</p>
        </div>
        <div className="agenda-filters">
          <button
            type="button"
            className={`agenda-filter${mineOnly ? ' agenda-filter--active' : ''}`}
            onClick={() => setMineOnly((v) => !v)}
          >
            Assigned to me
          </button>
          {pins.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`agenda-filter agenda-filter--pin${activePins.has(p.id) ? ' agenda-filter--active' : ''}`}
              style={activePins.has(p.id) ? { borderColor: p.color, color: p.color, background: `${p.color}14` } : undefined}
              onClick={() => togglePin(p.id)}
            >
              {p.isFocus ? '★' : '⚑'} {p.name}
            </button>
          ))}
        </div>
        <button type="button" className="view-btn" onClick={() => setShowDone((v) => !v)}>
          {showDone ? 'Hide' : 'Show'} completed <ChevronDown size={15} />
        </button>
      </header>

      {!hasTasks && (
        <div className="trash-empty">
          <CheckSquare size={40} strokeWidth={1.2} />
          <p>No tasks yet — open the board to create your first task.</p>
          <button type="button" className="view-btn view-btn--primary" onClick={onOpenBoard}>Open board</button>
        </div>
      )}

      <div className="agenda-cols">
        {GROUPS.filter((g) => g.key !== 'done' || showDone).map((g) => {
          const items = grouped.get(g.key) ?? []
          if (g.key !== 'done' && items.length === 0) return null
          return (
            <section key={g.key} className={`agenda-group agenda-group--${g.key}`}>
              <h2>
                {g.label}
                <span className="agenda-count">{items.length}</span>
              </h2>
              <div className="agenda-list">
                {items.map(renderTask)}
                {items.length === 0 && g.key === 'done' && (
                  <p className="agenda-empty">Nothing completed yet.</p>
                )}
              </div>
            </section>
          )
        })}
      </div>

      <button type="button" className="agenda-board-link" onClick={onOpenBoard}>
        Open kanban board →
      </button>
    </div>
  )
}
