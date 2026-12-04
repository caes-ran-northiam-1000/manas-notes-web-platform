import { useEffect, useState } from 'react'
import { Trash2, RotateCcw, X, FileText } from 'lucide-react'
import { SECTION_COLORS, type BoardState, type TaskItem } from '../../data/tasks'
import { fetchTrashedNotes, restoreTrashedNote, purgeTrashedNote } from '../../api'
import type { Note } from '../../data/notes'

interface Props {
  board: BoardState
  onBoardChange: React.Dispatch<React.SetStateAction<BoardState>>
  onNotesChanged?: () => void
}

const timeAgo = (ts: number) => {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export default function TrashView({ board, onBoardChange, onNotesChanged }: Props) {
  const [trashedNotes, setTrashedNotes] = useState<(Note & { trashed?: boolean })[]>([])
  const trashed = board.tasks.filter((t) => t.trashed)
  const sectionById = new Map(board.sections.map((s) => [s.id, s]))

  const refreshNotes = () => {
    fetchTrashedNotes()
      .then(setTrashedNotes)
      .catch(() => setTrashedNotes([]))
  }

  useEffect(refreshNotes, [])

  const restore = (id: string) =>
    onBoardChange((b: BoardState) => ({
      ...b,
      tasks: b.tasks.map((t: TaskItem) => (t.id === id ? { ...t, trashed: false, trashedAt: undefined } : t)),
    }))

  const destroy = (id: string) =>
    onBoardChange((b: BoardState) => ({ ...b, tasks: b.tasks.filter((t) => t.id !== id) }))

  const emptyBin = () => {
    onBoardChange((b: BoardState) => ({ ...b, tasks: b.tasks.filter((t) => !t.trashed) }))
    for (const n of trashedNotes) void purgeTrashedNote(n.id).catch(() => {})
    setTrashedNotes([])
    onNotesChanged?.()
  }

  const restoreNote = async (id: string) => {
    try {
      await restoreTrashedNote(id)
      setTrashedNotes((ns) => ns.filter((n) => n.id !== id))
      onNotesChanged?.()
    } catch {
      /* offline */
    }
  }

  const purgeNote = async (id: string) => {
    try {
      await purgeTrashedNote(id)
      setTrashedNotes((ns) => ns.filter((n) => n.id !== id))
    } catch {
      /* offline */
    }
  }

  const total = trashed.length + trashedNotes.length

  return (
    <div className="view-page">
      <header className="view-head">
        <div>
          <h1>Trash</h1>
          <p className="view-sub">
            {total} deleted item{total === 1 ? '' : 's'} — notes are recoverable until you empty the bin.
          </p>
        </div>
        {total > 0 && (
          <button type="button" className="view-btn view-btn--danger" onClick={emptyBin}>
            <Trash2 size={15} /> Empty trash
          </button>
        )}
      </header>

      {total === 0 ? (
        <div className="trash-empty">
          <Trash2 size={44} strokeWidth={1.2} />
          <p>Trash is empty.</p>
        </div>
      ) : (
        <div className="trash-list">
          {trashedNotes.map((n) => (
            <div key={`note-${n.id}`} className="trash-row">
              <FileText size={15} className="trash-note-icon" />
              <div className="trash-row__main">
                <span className="trash-row__title">{n.title || 'Untitled'}</span>
                <span className="trash-row__meta">Note{n.trashedAt ? ` · deleted ${timeAgo(n.trashedAt)}` : ''}</span>
              </div>
              <button type="button" className="trash-action" onClick={() => void restoreNote(n.id)}>
                <RotateCcw size={14} /> Restore
              </button>
              <button
                type="button"
                className="trash-action trash-action--danger"
                onClick={() => void purgeNote(n.id)}
                aria-label="Delete forever"
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {trashed.map((t) => {
            const sec = sectionById.get(t.sectionId)
            return (
              <div key={t.id} className="trash-row">
                <span
                  className="trash-dot"
                  style={{ background: sec ? SECTION_COLORS[sec.color].bar : '#999' }}
                />
                <div className="trash-row__main">
                  <span className="trash-row__title">{t.title}</span>
                  <span className="trash-row__meta">
                    {sec?.title ?? 'Task'}
                    {t.trashedAt ? ` · deleted ${timeAgo(t.trashedAt)}` : ''}
                  </span>
                </div>
                <button type="button" className="trash-action" onClick={() => restore(t.id)}>
                  <RotateCcw size={14} /> Restore
                </button>
                <button
                  type="button"
                  className="trash-action trash-action--danger"
                  onClick={() => destroy(t.id)}
                  aria-label="Delete forever"
                >
                  <X size={14} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
