import { useState } from 'react'
import { X, Flag, Calendar, Tag, MessageSquare, Plus, Trash2, Repeat, FileText } from 'lucide-react'
import { SECTION_COLORS, type BoardState, type TaskItem, type TaskSection } from '../data/tasks'
import { renderInline } from '../utils/format'
import type { Note } from '../data/notes'

interface Props {
  task: TaskItem | null
  board: BoardState
  onClose: () => void
  onChange: (id: string, patch: Partial<TaskItem>) => void
  onDelete: (id: string) => void
  notes?: Note[]
  onOpenNote?: (id: string) => void
}

const PRIORITIES: { key: NonNullable<TaskItem['priority']>; label: string; color: string }[] = [
  { key: 'high', label: 'High', color: '#e5484d' },
  { key: 'medium', label: 'Medium', color: '#f5a524' },
  { key: 'low', label: 'Low', color: '#8a8aab' },
]

const uid = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const REPEATS: { key: NonNullable<TaskItem['repeat']>; label: string }[] = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekdays', label: 'Weekdays' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
]

export default function TaskDrawer({ task, board, onClose, onChange, onDelete, notes = [], onOpenNote }: Props) {
  const [comment, setComment] = useState('')
  const [comments, setComments] = useState<{ id: string; text: string; ts: number }[]>([])
  const [newItem, setNewItem] = useState('')

  if (!task) return null
  const sec: TaskSection | undefined = board.sections.find((s) => s.id === task.sectionId)

  const setChecklist = (checklist: NonNullable<TaskItem['checklist']>) =>
    onChange(task.id, { checklist })

  const addChecklistItem = () => {
    const text = newItem.trim()
    if (!text) return
    setChecklist([...(task.checklist ?? []), { id: uid(), text, done: false }])
    setNewItem('')
  }

  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="task-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span className="drawer-section-chip" style={{ background: sec ? SECTION_COLORS[sec.color].bar : '#999' }}>
            {sec?.title ?? 'Task'}
          </span>
          <button type="button" className="board-icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="drawer-scroll">
          <button
            type="button"
            className={`task-check task-check--lg${task.done ? ' task-check--done' : ''}`}
            onClick={() => onChange(task.id, { done: !task.done })}
            aria-label="Toggle done"
          />
          <textarea
            className="drawer-title"
            defaultValue={task.title}
            rows={1}
            onBlur={(e) => onChange(task.id, { title: e.target.value })}
          />

          <div className="drawer-field">
            <Flag size={15} className="drawer-field__icon" />
            <span className="drawer-field__label">Priority</span>
            <div className="drawer-priority">
              {PRIORITIES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`drawer-pri${task.priority === p.key ? ' drawer-pri--active' : ''}`}
                  style={{ ['--pri' as string]: p.color }}
                  onClick={() => onChange(task.id, { priority: task.priority === p.key ? undefined : p.key })}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="drawer-field">
            <Calendar size={15} className="drawer-field__icon" />
            <span className="drawer-field__label">Due date</span>
            <input
              type="date"
              className="drawer-input"
              value={task.dueDate ?? ''}
              onChange={(e) => onChange(task.id, { dueDate: e.target.value || undefined })}
            />
          </div>

          <div className="drawer-field">
            <Repeat size={15} className="drawer-field__icon" />
            <span className="drawer-field__label">Repeat</span>
            <div className="drawer-priority">
              {REPEATS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`drawer-pri${task.repeat === r.key ? ' drawer-pri--active' : ''}`}
                  onClick={() => onChange(task.id, { repeat: task.repeat === r.key ? undefined : r.key })}
                >
                  {r.label}
                </button>
              ))}
              {!task.repeat && <span className="drawer-field__hint">Does not repeat</span>}
            </div>
          </div>

          {!task.sourceNoteId && notes.length > 0 && (
            <div className="drawer-field">
              <FileText size={15} className="drawer-field__icon" />
              <span className="drawer-field__label">Link note</span>
              <select
                className="drawer-input"
                value=""
                onChange={(e) => e.target.value && onChange(task.id, { sourceNoteId: e.target.value })}
              >
                <option value="">Choose a note…</option>
                {notes.map((n) => (
                  <option key={n.id} value={n.id}>{n.title || 'Untitled'}</option>
                ))}
              </select>
            </div>
          )}

          {task.sourceNoteId && (() => {
            const src = notes.find((n) => n.id === task.sourceNoteId)
            return (
              <div className="drawer-field">
                <FileText size={15} className="drawer-field__icon" />
                <span className="drawer-field__label">From note</span>
                <button
                  type="button"
                  className="drawer-pri drawer-pri--link"
                  onClick={() => src && onOpenNote?.(src.id)}
                  disabled={!src}
                >
                  {src ? src.title || 'Untitled' : 'Note unavailable'}
                </button>
                <button
                  type="button"
                  className="drawer-pri"
                  onClick={() => onChange(task.id, { sourceNoteId: undefined })}
                >
                  Unlink
                </button>
              </div>
            )
          })()}

          <div className="drawer-field">
            <Flag size={15} className="drawer-field__icon" />
            <span className="drawer-field__label">Pin</span>
            <div className="drawer-priority">
              {(board.pins ?? []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`drawer-pri${task.pinId === p.id ? ' drawer-pri--active' : ''}`}
                  style={{ ['--pri' as string]: p.color }}
                  onClick={() => onChange(task.id, { pinId: task.pinId === p.id ? undefined : p.id })}
                >
                  {p.isFocus ? '★' : '⚑'} {p.name}
                </button>
              ))}
              {task.pinId && (
                <button
                  type="button"
                  className="drawer-pri"
                  onClick={() => onChange(task.id, { pinId: undefined })}
                >
                  None
                </button>
              )}
            </div>
          </div>

          <div className="drawer-field">
            <Tag size={15} className="drawer-field__icon" />
            <span className="drawer-field__label">Tag</span>
            <input
              className="drawer-input"
              placeholder="Add tag…"
              defaultValue={task.tag ?? ''}
              onBlur={(e) => onChange(task.id, { tag: e.target.value || undefined })}
            />
          </div>

          <div className="drawer-field drawer-field--col">
            <span className="drawer-field__label">Description</span>
            <textarea
              className="drawer-desc"
              placeholder="Add a description…"
              defaultValue={task.description ?? ''}
              onBlur={(e) => onChange(task.id, { description: e.target.value || undefined })}
            />
          </div>

          <div className="drawer-section">
            <div className="drawer-section__head">
              <CheckSquareIcon />
              <span>Checklist</span>
              {task.checklist?.length ? (
                <span className="drawer-count">
                  {task.checklist.filter((c) => c.done).length}/{task.checklist.length}
                </span>
              ) : null}
            </div>
            <ul className="drawer-checklist">
              {(task.checklist ?? []).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={`mini-check${c.done ? ' mini-check--done' : ''}`}
                    onClick={() =>
                      setChecklist(task.checklist!.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))
                    }
                  />
                  <span className={c.done ? 'agenda-check-done' : ''}>{c.text}</span>
                  <button
                    type="button"
                    className="drawer-item-del"
                    onClick={() => setChecklist(task.checklist!.filter((x) => x.id !== c.id))}
                    aria-label="Remove"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
            <div className="drawer-add-item">
              <Plus size={14} />
              <input
                placeholder="Add an item"
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addChecklistItem()}
              />
            </div>
          </div>

          <div className="drawer-section">
            <div className="drawer-section__head">
              <MessageSquare size={15} />
              <span>Comments</span>
            </div>
            {comments.length === 0 && <p className="drawer-empty">No comments yet.</p>}
            {comments.map((c) => (
              <div key={c.id} className="drawer-comment">
                <span className="task-avatar">NR</span>
                <div>
                  <strong>Northiam Ran</strong>{' '}
                  <small>{new Date(c.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small>
                  <p>{renderInline(c.text)}</p>
                </div>
              </div>
            ))}
            <div className="drawer-add-comment">
              <input
                placeholder="Write a comment…"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && comment.trim()) {
                    setComments((cs) => [...cs, { id: uid(), text: comment.trim(), ts: Date.now() }])
                    setComment('')
                  }
                }}
              />
            </div>
          </div>
        </div>

        <div className="drawer-foot">
          <button type="button" className="drawer-delete" onClick={() => { onDelete(task.id); onClose() }}>
            <Trash2 size={15} /> Delete task
          </button>
        </div>
      </aside>
    </div>
  )
}

function CheckSquareIcon() {
  return <CheckSquareGlyph />
}
function CheckSquareGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
  )
}
