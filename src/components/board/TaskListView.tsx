import { SECTION_COLORS, type BoardState, type TaskItem } from '../../data/tasks'
import { TaskCard } from './TaskCard'

export interface ListViewProps {
  board: BoardState
  tasksBySection: Map<string, TaskItem[]>
  onToggle: (id: string) => void
  onDelete: (id: string) => void
  onOpen: (id: string) => void
  onMove?: (id: string, dir: -1 | 1) => void
}

export function TaskListView({ board, tasksBySection, onToggle, onDelete, onOpen, onMove }: ListViewProps) {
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
              <TaskCard key={t.id} task={t} onToggle={onToggle} onDelete={onDelete} onOpen={onOpen} onMove={onMove} siblings={tasks} />
            ))}
          </section>
        )
      })}
    </div>
  )
}

