import { useEffect, useState } from 'react'
import { ChevronDown, FileText, MoreHorizontal, Plus, Star } from 'lucide-react'
import { NOTE_TEMPLATES, type Note } from '../data/notes'
import type { RailView } from './SidebarRail'

interface Props {
  active: RailView
  notes: Note[]
  activeNoteId: string
  open: boolean
  widthStyle?: React.CSSProperties
  onResizeStart?: (e: React.PointerEvent<HTMLDivElement>) => void
  onNavigate: (view: RailView) => void
  onSearch: () => void
  onAccount: () => void
  onClose: () => void
  onSelectNote: (id: string) => void
  onNewNote: (templateId?: string) => void
  onTogglePin: (id: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onAskAI: () => void
}

export default function SidePanel({
  active,
  notes,
  activeNoteId,
  open,
  widthStyle,
  onResizeStart,
  onSelectNote,
  onNewNote,
  onTogglePin,
  onDuplicate,
  onDelete,
}: Props) {
  const [query, setQuery] = useState('')
  const [tplOpen, setTplOpen] = useState(false)
  const [menuId, setMenuId] = useState<string | null>(null)

  useEffect(() => {
    if (!menuId) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('.side-note')) return
      setMenuId(null)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [menuId])
  const q = query.trim().toLowerCase()
  const filtered = notes
    .filter((n) => !q || n.title.toLowerCase().includes(q) || n.contentHtml.toLowerCase().includes(q))
    .sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0))

  return (
    <aside className={`side-panel${open ? ' side-panel--open' : ''}`} style={widthStyle} aria-label="Pages panel">
      <div className="side-scroll">
        <section className="side-pages">
          <div className="side-pages__head">
            <span>Pages</span>
            <div className="side-pages__actions">
              <button type="button" className="side-icon-btn" onClick={() => onNewNote()} aria-label="New page"><Plus size={15} /></button>
              <div className="side-tpl">
                <button type="button" className="side-icon-btn" onClick={() => setTplOpen((v) => !v)} aria-label="Templates"><ChevronDown size={15} /></button>
                {tplOpen && (
                  <div className="side-tpl__menu">
                    {NOTE_TEMPLATES.map((t) => (
                      <button key={t.id} type="button" onClick={() => { onNewNote(t.id); setTplOpen(false) }}>{t.label}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="side-pages__new">
            <button type="button" className="side-new" onClick={() => onNewNote()}><Plus size={15} /> New page</button>
          </div>

          <input
            className="side-pages__search"
            type="search"
            placeholder="Search pages…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          <div className="side-pages__list">
            {filtered.length === 0 && <p className="side-empty">No pages match.</p>}
            {filtered.map((note) => (
              <div
                key={note.id}
                className={`side-note${note.id === activeNoteId ? ' side-note--active' : ''}`}
                onClick={() => { setMenuId(null); onSelectNote(note.id) }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectNote(note.id)}
              >
                <FileText size={15} className="side-note__icon" />
                <span className="side-note__title">
                  {note.title}
                  {note.pinned && <Star size={10} className="side-note__pin" fill="currentColor" />}
                </span>
                <span className="side-note__actions">
                  <button type="button" className="side-mini" title="More" aria-label="More" onClick={(e) => { e.stopPropagation(); setMenuId(menuId === note.id ? null : note.id) }}><MoreHorizontal size={12} /></button>
                  {menuId === note.id && (
                    <div className="side-note__menu" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => { setMenuId(null); onTogglePin(note.id) }}>{note.pinned ? 'Unpin' : 'Pin'}</button>
                      <button type="button" onClick={() => { setMenuId(null); onDuplicate(note.id) }}>Duplicate</button>
                      <button type="button" className="side-note__menu-danger" onClick={() => { setMenuId(null); onDelete(note.id) }}>Delete</button>
                    </div>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {open && active === 'notes' && onResizeStart && <div className="side-resize" onPointerDown={onResizeStart} aria-hidden />}
    </aside>
  )
}
