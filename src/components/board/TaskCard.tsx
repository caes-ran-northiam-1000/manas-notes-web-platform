import { Check, Star, X } from 'lucide-react'
import type { TaskItem } from '../../data/tasks'

export interface TaskCardProps {
  task: TaskItem
  onToggle: (id: string) => void
  onDelete: (id: string) => void
  onOpen: (id: string) => void
  onPin?: (id: string) => void
  onMove?: (id: string, dir: -1 | 1) => void
  siblings?: TaskItem[]
}

export function TaskCard({ task, onToggle, onDelete, onOpen, onPin, onMove, siblings }: TaskCardProps) {
  const idx = siblings ? siblings.findIndex((t) => t.id === task.id) : -1
  const canUp = idx > 0
  const canDown = idx >= 0 && idx < (siblings?.length ?? 0) - 1
  return (
    <div
      className={`task-card${task.done ? ' task-card--done' : ''}`}
      draggable
      tabIndex={0}
      role="button"
      aria-label={`Task: ${task.title}. Press Enter to open, Alt+Up or Alt+Down to reorder.`}
      onClick={() => onOpen(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onOpen(task.id)
        } else if (e.altKey && e.key === 'ArrowUp' && canUp) {
          e.preventDefault()
          onMove?.(task.id, -1)
        } else if (e.altKey && e.key === 'ArrowDown' && canDown) {
          e.preventDefault()
          onMove?.(task.id, 1)
        }
      }}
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

