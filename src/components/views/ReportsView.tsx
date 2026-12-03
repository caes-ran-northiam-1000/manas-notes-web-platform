import { CheckCircle2, ListChecks, TrendingUp, FolderKanban, Users } from 'lucide-react'
import { SECTION_COLORS, type BoardState } from '../../data/tasks'

interface Props {
  board: BoardState
}

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function ReportsView({ board }: Props) {
  const tasks = board.tasks.filter((t) => !t.trashed)
  const total = tasks.length
  const done = tasks.filter((t) => t.done).length
  const open = total - done
  const rate = total ? Math.round((done / total) * 100) : 0
  const maxSection = Math.max(1, ...board.sections.map((s) => tasks.filter((t) => t.sectionId === s.id).length))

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
  ]

  return (
    <div className="view-page">
      <header className="view-head">
        <div>
          <h1>Reports</h1>
          <p className="view-sub">How your workspace is progressing.</p>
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

      <p className="view-footnote">{open} task{open === 1 ? '' : 's'} still open — keep going.</p>
    </div>
  )
}
