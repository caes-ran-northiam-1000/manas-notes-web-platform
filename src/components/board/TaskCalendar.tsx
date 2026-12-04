import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { SECTION_COLORS, type BoardState, type TaskItem } from '../../data/tasks'

export function TaskCalendar({ board, onOpen }: { board: BoardState; onOpen: (id: string) => void }) {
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
    const [dy = 0, dm = 0, dd = 0] = t.dueDate.split('-').map(Number)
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
