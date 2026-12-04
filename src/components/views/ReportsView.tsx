import { useMemo, useState } from 'react'
import { CheckCircle2, ListChecks, TrendingUp, FolderKanban, Users, Download } from 'lucide-react'
import { SECTION_COLORS, type BoardState, type TaskItem } from '../../data/tasks'

interface Props {
  board: BoardState
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const DAY = 86400000

function inRange(ts: number | undefined, from: number, to: number): boolean {
  return ts != null && ts >= from && ts <= to
}

export default function ReportsView({ board }: Props) {
  const [rangeDays, setRangeDays] = useState(30)
  const now = Date.now()
  const from = now - rangeDays * DAY
  const to = now

  const tasks = useMemo(() => board.tasks.filter((t) => !t.trashed), [board.tasks])
  // "Created in range" cohort for trend metrics; completed-in-range for velocity.
  const cohort = tasks.filter((t) => inRange(t.createdAt ?? t.updatedAt, from, to))
  const completedInRange = tasks.filter((t) => t.done && inRange(t.doneAt, from, to))

  const total = tasks.length
  const done = tasks.filter((t) => t.done).length
  const open = total - done
  const rate = total ? Math.round((done / total) * 100) : 0
  const maxSection = Math.max(1, ...board.sections.map((s) => tasks.filter((t) => t.sectionId === s.id).length))

  // Velocity: completions per week within the range.
  const weeks = Math.max(1, Math.ceil(rangeDays / 7))
  const velocity = useMemo(() => {
    const buckets = Array.from({ length: weeks }, () => 0)
    for (const t of completedInRange) {
      if (!t.doneAt) continue
      const w = Math.min(weeks - 1, Math.floor((t.doneAt - from) / (7 * DAY)))
      buckets[Math.max(0, w)] = (buckets[Math.max(0, w)] ?? 0) + 1
    }
    return buckets
  }, [completedInRange, from, weeks])
  const avgVelocity = completedInRange.length / weeks

  // Cycle time: createdAt -> doneAt for tasks completed in range.
  const cycleTimes = completedInRange
    .filter((t) => t.createdAt && t.doneAt && t.doneAt >= t.createdAt)
    .map((t) => (t.doneAt! - t.createdAt!) / DAY)
  const avgCycle = cycleTimes.length ? cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length : null

  // Overdue rate among open tasks due before today.
  const todayIso = isoDay(new Date())
  const overdueOpen = tasks.filter((t) => !t.done && t.dueDate && t.dueDate < todayIso)
  const datedOpen = tasks.filter((t) => !t.done && t.dueDate)
  const overdueRate = datedOpen.length ? Math.round((overdueOpen.length / datedOpen.length) * 100) : 0

  // Per-tag / per-section breakdown for the range cohort.
  const byTag = useMemo(() => {
    const map = new Map<string, { total: number; done: number; cycleSum: number; cycleN: number }>()
    for (const t of cohort) {
      const key = t.tag?.trim() || t.sectionId
      const cur = map.get(key) ?? { total: 0, done: 0, cycleSum: 0, cycleN: 0 }
      cur.total += 1
      if (t.done) {
        cur.done += 1
        if (t.createdAt && t.doneAt && t.doneAt >= t.createdAt) {
          cur.cycleSum += (t.doneAt - t.createdAt) / DAY
          cur.cycleN += 1
        }
      }
      map.set(key, cur)
    }
    return [...map.entries()]
      .map(([name, v]) => ({
        name,
        total: v.total,
        done: v.done,
        rate: v.total ? Math.round((v.done / v.total) * 100) : 0,
        avgCycle: v.cycleN ? v.cycleSum / v.cycleN : null,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
  }, [cohort])

  const exportCsv = () => {
    const header = 'id,title,tag,section,assignee,dueDate,done,createdAt,doneAt,repeat,sourceNoteId\n'
    const rows = tasks.map((t: TaskItem) =>
      [t.id, t.title, t.tag ?? '', t.sectionId, t.assignee ?? '', t.dueDate ?? '', t.done ? 1 : 0, t.createdAt ?? '', t.doneAt ?? '', t.repeat ?? '', t.sourceNoteId ?? '']
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    )
    const blob = new Blob([header + rows.join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `tasks-report-${isoDay(new Date())}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (6 - i))
    return d
  })
  const activityWeek = days.map((d) => {
    const iso = isoDay(d)
    return {
      day: d.toLocaleDateString(undefined, { weekday: 'short' }),
      done: tasks.filter((t) => t.done && t.doneAt && isoDay(new Date(t.doneAt)) === iso).length,
      due: tasks.filter((t) => !t.done && t.dueDate === iso).length,
    }
  })
  const maxWeek = Math.max(1, ...activityWeek.flatMap((d) => [d.done, d.due]))

  const assigneeMap = new Map<string, { open: number; done: number }>()
  for (const t of tasks) {
    const name = t.assignee?.trim()
    if (!name) continue
    const cur = assigneeMap.get(name) ?? { open: 0, done: 0 }
    if (t.done) cur.done += 1
    else cur.open += 1
    assigneeMap.set(name, cur)
  }
  const assignees = [...assigneeMap.entries()]
    .map(([name, v]) => ({ name, open: v.open, done: v.done, total: v.open + v.done }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6)

  const stats = [
    { icon: ListChecks, label: 'Total tasks', value: total, tint: '#1891ff' },
    { icon: CheckCircle2, label: 'Completed', value: done, tint: '#12b23a' },
    { icon: TrendingUp, label: 'Completion rate', value: `${rate}%`, tint: '#8b5cf6' },
    { icon: FolderKanban, label: 'Sections', value: board.sections.length, tint: '#f97316' },
    { icon: TrendingUp, label: `Velocity (${rangeDays}d)`, value: `${avgVelocity.toFixed(1)}/wk`, tint: '#0e9e9b' },
    { icon: ListChecks, label: 'Avg cycle time', value: avgCycle == null ? '—' : `${avgCycle.toFixed(1)}d`, tint: '#f5a524' },
    { icon: Users, label: 'Overdue rate', value: `${overdueRate}%`, tint: '#e5484d' },
  ]

  return (
    <div className="view-page">
      <header className="view-head">
        <div>
          <h1>Reports</h1>
          <p className="view-sub">How your workspace is progressing.</p>
        </div>
        <div className="agenda-filters">
          <select
            className="agenda-filter"
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            aria-label="Date range"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button type="button" className="view-btn" onClick={exportCsv}>
            <Download size={15} /> CSV
          </button>
        </div>
      </header>

      <div className="stat-grid">
        {stats.map((s) => (
          <div key={s.label} className="stat-card">
            <span className="stat-icon" style={{ background: `${s.tint}1a`, color: s.tint }}>
              <s.icon size={20} />
            </span>
            <div>
              <div className="stat-value">{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="report-cols">
        <section className="panel-card">
          <div className="panel-card__head"><h2>Tasks by section</h2></div>
          <div className="bar-list">
            {board.sections.map((s) => {
              const count = tasks.filter((t) => t.sectionId === s.id).length
              return (
                <div key={s.id} className="bar-row">
                  <span className="bar-label">{s.title}</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${(count / maxSection) * 100}%`,
                        background: SECTION_COLORS[s.color].bar,
                      }}
                    />
                  </div>
                  <span className="bar-count">{count}</span>
                </div>
              )
            })}
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-card__head"><h2>Last 7 days</h2></div>
          <div className="week-chart">
            {activityWeek.map((d) => (
              <div key={d.day} className="week-col">
                <div className="week-bars">
                  <div
                    className="week-bar week-bar--done"
                    style={{ height: `${(d.done / maxWeek) * 100}%` }}
                    title={`${d.done} completed`}
                  />
                  <div
                    className="week-bar week-bar--created"
                    style={{ height: `${(d.due / maxWeek) * 100}%` }}
                    title={`${d.due} due`}
                  />
                </div>
                <span className="week-day">{d.day}</span>
              </div>
            ))}
          </div>
          <div className="legend">
            <span><i className="legend-dot legend-dot--done" /> Completed</span>
            <span><i className="legend-dot legend-dot--created" /> Due</span>
          </div>
        </section>
      </div>

      <section className="panel-card">
        <div className="panel-card__head">
          <h2>By assignee</h2>
          <Users size={16} className="muted" />
        </div>
        <div className="assignee-list">
          {assignees.length ? assignees.map((p) => {
            const pRate = p.total ? Math.round((p.done / p.total) * 100) : 0
            return (
              <div key={p.name} className="assignee-row">
                <span className="member-avatar member-avatar--lg">
                  {p.name.split(' ').map((w) => w[0]).join('')}
                </span>
                <span className="assignee-name">{p.name}</span>
                <div className="progress-track progress-track--grow">
                  <div className="progress-fill" style={{ width: `${pRate}%`, background: '#1891ff' }} />
                </div>
                <span className="assignee-stats">{p.done}/{p.total} done</span>
              </div>
            )
          }) : <p className="agenda-empty">No assignees yet — set assignee on tasks to see people stats.</p>}
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-card__head">
          <h2>Velocity — completions per week</h2>
        </div>
        <div className="week-chart">
          {velocity.map((v, i) => (
            <div key={i} className="week-col">
              <div className="week-bars">
                <div className="week-bar week-bar--done" style={{ height: `${Math.min(100, (v / Math.max(1, ...velocity)) * 100)}%` }} title={`${v} completed`} />
              </div>
              <span className="week-day">W{i + 1}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <div className="panel-card__head">
          <h2>By tag / section — last {rangeDays} days</h2>
        </div>
        <div className="bar-list">
          {byTag.map((row) => (
            <div key={row.name} className="bar-row">
              <span className="bar-label">{row.name}</span>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${row.rate}%`, background: '#1891ff' }} />
              </div>
              <span className="bar-count">{row.done}/{row.total}{row.avgCycle != null ? ` · ${row.avgCycle.toFixed(1)}d` : ''}</span>
            </div>
          ))}
          {!byTag.length && <p className="agenda-empty">No tasks created in this range.</p>}
        </div>
      </section>

      <p className="view-footnote">{open} task{open === 1 ? '' : 's'} still open — keep going.</p>
    </div>
  )
}
