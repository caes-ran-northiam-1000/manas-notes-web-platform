import { useState } from 'react'
import { Plus, Search, FileText, Sparkles, Star, Copy, Trash2, ChevronDown, X } from 'lucide-react'
import type { Note } from '../data/notes'
import { NOTE_TEMPLATES } from '../data/notes'

interface Props {
  notes: Note[]
  activeId: string
  onSelect: (id: string) => void
  onNewNote: (templateId?: string) => void
  onTogglePin: (id: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onAskAI?: () => void
  open?: boolean
  onClose?: () => void
}

export default function NotesPanel({ notes, activeId, onSelect, onNewNote, onTogglePin, onDuplicate, onDelete, onAskAI, open = true, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [tplOpen, setTplOpen] = useState(false)
  const q = query.trim().toLowerCase()
  const filtered = notes
    .filter((n) => !q || n.title.toLowerCase().includes(q) || n.contentHtml.toLowerCase().includes(q))
    .sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false))

  return (
    <>
      {open && <div className="notes-backdrop" onClick={onClose} aria-hidden />}
      <aside className={`notes-panel${open ? ' notes-panel--open' : ''}`}>
      <div className="notes-panel__top">
        {onClose && (
          <button type="button" className="notes-icon-btn notes-panel__close" onClick={onClose} aria-label="Close pages">
            <X size={16} />
          </button>
        )}
        <div className="notes-new-wrap">
          <button type="button" className="notes-back" onClick={() => onNewNote()}>
            <Plus size={16} />
            <span>New Note</span>
          </button>
          <button
            type="button"
            className="notes-back notes-back--tpl"
            onClick={() => setTplOpen((v) => !v)}
            aria-label="Note templates"
          >
            <ChevronDown size={14} />
          </button>
          {tplOpen && (
            <div className="board-menu notes-tpl-menu">
              {NOTE_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onNewNote(t.id)
                    setTplOpen(false)
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="notes-search">
        <Search size={16} />
        <input
          type="search"
          placeholder="Search pages…"
          aria-label="Search pages"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="notes-scroll">
        <div className="notes-section">
          <div className="notes-section__header">
            <button type="button" className="notes-section__toggle">
              Pages
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
                <path
                  fillRule="evenodd"
                  d="M5.98 5.89a1 1 0 0 1 1.13-.41 1 1 0 0 1 .41.41l2.5 3a1 1 0 0 1 0 1.2l-2.5 3a1 1 0 0 1-1.54-1.27l2.23-2.68-2.23-2.68a1 1 0 0 1-.41-.55 1 1 0 0 1 0-.6Z"
                />
              </svg>
            </button>
            <button type="button" className="notes-icon-btn" aria-label="New page" onClick={() => onNewNote()}>
              <Plus size={16} />
            </button>
          </div>

          <div className="notes-list">
            {filtered.length === 0 && <p className="notes-empty">No pages match.</p>}
            {filtered.map((note) => (
              <div
                key={note.id}
                className={`note-item${note.id === activeId ? ' note-item--active' : ''}`}
                onClick={() => onSelect(note.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelect(note.id)}
              >
                <span className="note-item__icon">
                  <FileText size={18} strokeWidth={1.6} />
                </span>
                <span className="note-item__title">
                  {note.title}
                  {note.pinned && <Star size={11} className="note-item__pin" fill="currentColor" />}
                </span>
                <span className="note-item__actions">
                  <button
                    type="button"
                    className={`note-action${note.pinned ? ' note-action--on' : ''}`}
                    title={note.pinned ? 'Unpin' : 'Pin to top'}
                    onClick={(e) => {
                      e.stopPropagation()
                      onTogglePin(note.id)
                    }}
                  >
                    <Star size={13} fill={note.pinned ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    className="note-action"
                    title="Duplicate"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDuplicate(note.id)
                    }}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    className="note-action note-action--danger"
                    title="Delete"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDelete(note.id)
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="notes-section">
          <div className="notes-section__header">
            <span className="notes-section__label">Custom Templates</span>
            <button type="button" className="notes-icon-btn" aria-label="New template">
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="notes-ai">
        <button type="button" className="notes-ai__btn" onClick={onAskAI}>
          <Sparkles size={22} strokeWidth={1.8} />
          <span>Ask AI</span>
        </button>
      </div>
      </aside>
    </>
  )
}
