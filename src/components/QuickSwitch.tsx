import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, ListTodo, Search, CornerDownLeft, MessageSquare, NotebookPen } from 'lucide-react'
import type { Note } from '../data/notes'
import { type BoardState, type TaskItem } from '../data/tasks'
import { CHAT_KEY } from './ChatPanel'
import { DOCS_KEY } from './DocsPanel'
import { storeGet } from '../services/localStore'

interface Props {
  open: boolean
  notes: Note[]
  board: BoardState
  onClose: () => void
  onSelectNote: (id: string) => void
  onSelectTask: (id: string) => void
  onSelectDoc: (id: string) => void
  onSelectChat: () => void
}

type RowKind = 'note' | 'task' | 'doc' | 'chat'

interface Row {
  kind: RowKind
  id: string
  label: string
  sub: string
  haystack: string
}

interface StoredDoc {
  id: string
  title: string
  contentHtml: string
}

interface StoredChatMessage {
  id: string
  author: string
  text: string
  ts: number
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function readJson<T>(key: string): T[] {
  try {
    const raw = storeGet(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

const KIND_ORDER: Record<RowKind, number> = { note: 0, task: 1, doc: 2, chat: 3 }

export default function QuickSwitch({ open, notes, board, onClose, onSelectNote, onSelectTask, onSelectDoc, onSelectChat }: Props) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setIdx(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const rows = useMemo<Row[]>(() => {
    if (!open) return []
    const query = q.trim().toLowerCase()
    const secById = new Map(board.sections.map((s) => [s.id, s]))

    const noteRows: Row[] = notes.map((n) => {
      const text = stripHtml(n.contentHtml)
      return {
        kind: 'note',
        id: n.id,
        label: n.title || 'Untitled',
        sub: 'Page',
        haystack: `${n.title} ${text}`.toLowerCase(),
      }
    })

    const taskRows: Row[] = board.tasks
      .filter((t) => !t.trashed)
      .map((t: TaskItem) => {
        const section = secById.get(t.sectionId)
        const checklist = (t.checklist ?? []).map((c) => c.text).join(' ')
        return {
          kind: 'task',
          id: t.id,
          label: t.title,
          sub: [section?.title ?? 'Task', t.tag, t.assignee].filter(Boolean).join(' · '),
          haystack: [t.title, t.tag, t.assignee, t.description, checklist, section?.title]
            .filter(Boolean)
            .join(' ')
            .toLowerCase(),
        }
      })

    const docRows: Row[] = readJson<StoredDoc>(DOCS_KEY).map((d) => {
      const text = stripHtml(d.contentHtml)
      return {
        kind: 'doc',
        id: d.id,
        label: d.title || 'Untitled document',
        sub: 'Document',
        haystack: `${d.title} ${text}`.toLowerCase(),
      }
    })

    const chatRows: Row[] = readJson<StoredChatMessage>(CHAT_KEY).map((m) => ({
      kind: 'chat',
      id: m.id,
      label: m.text,
      sub: `${m.author} · Chat`,
      haystack: `${m.author} ${m.text}`.toLowerCase(),
    }))

    const all = [...noteRows, ...taskRows, ...docRows, ...chatRows].sort(
      (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.label.localeCompare(b.label),
    )
    if (!query) return all.slice(0, 20)
    return all
      .filter((r) => r.haystack.includes(query) || r.label.toLowerCase().includes(query) || r.sub.toLowerCase().includes(query))
      .slice(0, 20)
  }, [q, notes, board, open])

  useEffect(() => setIdx(0), [q])

  if (!open) return null

  const pick = (r: Row) => {
    if (r.kind === 'note') onSelectNote(r.id)
    else if (r.kind === 'task') onSelectTask(r.id)
    else if (r.kind === 'doc') onSelectDoc(r.id)
    else onSelectChat()
    onClose()
  }

  return (
    <div className="qs-scrim" onClick={onClose}>
      <div className="quick-switch" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Quick switcher">
        <div className="qs-input">
          <Search size={17} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, Math.max(rows.length - 1, 0))) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
              if (e.key === 'Enter' && rows[idx]) pick(rows[idx])
              if (e.key === 'Escape') onClose()
            }}
            placeholder="Search notes, tasks, documents, chat…"
          />
          <kbd>esc</kbd>
        </div>
        <div className="qs-list">
          {rows.length === 0 && <p className="qs-empty">No results.</p>}
          {rows.map((r, i) => (
            <button
              key={`${r.kind}-${r.id}`}
              type="button"
              className={`qs-row${i === idx ? ' qs-row--active' : ''}`}
              onMouseEnter={() => setIdx(i)}
              onClick={() => pick(r)}
            >
              <span className={`qs-icon qs-icon--${r.kind}`}>
                {r.kind === 'note' ? <FileText size={15} /> : r.kind === 'task' ? <ListTodo size={15} /> : r.kind === 'doc' ? <NotebookPen size={15} /> : <MessageSquare size={15} />}
              </span>
              <span className="qs-label">{r.label}</span>
              <span className="qs-sub">{r.sub}</span>
              {i === idx && <CornerDownLeft size={14} className="qs-enter" />}
            </button>
          ))}
        </div>
        <div className="qs-foot">
          <span><kbd>↑↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    </div>
  )
}
