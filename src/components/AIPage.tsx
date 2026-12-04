import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, Paperclip, Pencil, Pin, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import AIPanel from './AIPanel'
import type { Note } from '../data/notes'
import { storeGet, storeSet } from '../services/localStore'

interface Conv {
  id: string
  title: string
  pinned?: boolean
  archived?: boolean
  deletedAt?: number
  noteIds?: string[]
  updatedAt: number
}

const KEY = 'manas-ai-conversations:v1'
const uid = () => `conv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const skey = (id: string) => `manas-ai-conv:${id}`

function load(): Conv[] {
  try {
    const raw = storeGet(KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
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

type Tab = 'all' | 'pinned' | 'archived' | 'deleted'

export default function AIPage({ notes }: { notes: Note[] }) {
  const [convs, setConvs] = useState<Conv[]>(load)
  const [activeId, setActiveId] = useState('')
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    try {
      storeSet(KEY, JSON.stringify(convs))
    } catch {
      /* ignore */
    }
  }, [convs])

  const patch = (id: string, p: Partial<Conv>) =>
    setConvs((cs) => cs.map((c) => (c.id === id ? { ...c, ...p, updatedAt: Date.now() } : c)))

  const create = () => {
    const id = uid()
    setConvs((cs) => [{ id, title: 'New conversation', updatedAt: Date.now() }, ...cs])
    setActiveId(id)
  }

  const touch = (id: string, messages: { role: string; text: string }[]) => {
    setConvs((cs) =>
      cs.map((c) => {
        if (c.id !== id) return c
        const firstUser = messages.find((m) => m.role === 'user')?.text.trim()
        const auto = c.title === 'New conversation' && firstUser ? firstUser.slice(0, 60) : c.title
        return { ...c, title: auto, updatedAt: Date.now() }
      }),
    )
  }

  const query = q.trim().toLowerCase()
  const list = convs
    .filter((c) => {
      if (tab === 'pinned') return c.pinned && !c.archived && !c.deletedAt
      if (tab === 'archived') return c.archived && !c.deletedAt
      if (tab === 'deleted') return Boolean(c.deletedAt)
      return !c.archived && !c.deletedAt
    })
    .filter((c) => !query || c.title.toLowerCase().includes(query))
    .sort((a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.updatedAt - a.updatedAt)

  const current = convs.find((c) => c.id === activeId && !c.deletedAt) ?? list.find((c) => !c.archived) ?? null
  const extras = (current?.noteIds ?? [])
    .map((id) => notes.find((n) => n.id === id))
    .filter((n): n is Note => Boolean(n))
    .map((n) => ({ title: n.title || 'Untitled', content: stripHtml(n.contentHtml) }))

  return (
    <div className="ai-page">
      <aside className="ai-page__side">
        <div className="ai-page__side-head">
          <strong>Conversations</strong>
          <button type="button" className="ai-page__new" onClick={create}>
            <Plus size={15} /> New
          </button>
        </div>
        <label className="ai-page__search">
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations" />
        </label>
        <div className="ai-page__tabs">
          {(['all', 'pinned', 'archived', 'deleted'] as Tab[]).map((t) => (
            <button key={t} type="button" className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="ai-page__attach">
          <button type="button" onClick={() => setPickerOpen((v) => !v)}>
            <Paperclip size={13} /> Attach notes
          </button>
          {pickerOpen && current && (
            <div className="ai-page__picker">
              {notes.map((n) => {
                const on = current.noteIds?.includes(n.id)
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={on ? 'on' : ''}
                    onClick={() =>
                      patch(current.id, {
                        noteIds: on ? (current.noteIds ?? []).filter((x) => x !== n.id) : [...(current.noteIds ?? []), n.id],
                      })
                    }
                  >
                    {n.title || 'Untitled'}
                  </button>
                )
              })}
              {!notes.length && <p className="ai-page__empty">No notes yet.</p>}
            </div>
          )}
        </div>
        <div className="ai-page__list">
          {list.map((c) => (
            <div key={c.id} className={`ai-conv${current?.id === c.id ? ' ai-conv--active' : ''}`}>
              <button type="button" className="ai-conv__main" onClick={() => setActiveId(c.id)}>
                <span className="ai-conv__title">
                  {c.pinned && <Pin size={11} />}
                  {c.title}
                </span>
                <span className="ai-conv__date">{new Date(c.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
              </button>
              <div className="ai-conv__acts">
                {!c.deletedAt && (
                  <>
                    <button type="button" title="Rename" onClick={() => { const t = window.prompt('Rename conversation', c.title); if (t?.trim()) patch(c.id, { title: t.trim() }) }}>
                      <Pencil size={13} />
                    </button>
                    <button type="button" title={c.pinned ? 'Unpin' : 'Pin'} onClick={() => patch(c.id, { pinned: !c.pinned })}>
                      <Pin size={13} />
                    </button>
                    <button type="button" title={c.archived ? 'Restore' : 'Archive'} onClick={() => patch(c.id, { archived: !c.archived })}>
                      {c.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                    </button>
                    <button type="button" title="Delete" onClick={() => { patch(c.id, { deletedAt: Date.now() }); if (activeId === c.id) setActiveId('') }}>
                      <Trash2 size={13} />
                    </button>
                  </>
                )}
                {c.deletedAt && (
                  <button type="button" title="Restore" onClick={() => patch(c.id, { deletedAt: undefined })}>
                    <ArchiveRestore size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
          {!list.length && <p className="ai-page__empty">No conversations.</p>}
        </div>
      </aside>

      <main className="ai-page__main">
        {current ? (
          <AIPanel
            key={current.id}
            storageKey={skey(current.id)}
            onMessagesChange={(m) => touch(current.id, m)}
            contextExtras={extras}
            context={null}
            currentHtml=""
            onInsert={() => {}}
            onReplace={() => {}}
            onCreateNote={() => {}}
          />
        ) : (
          <div className="ai-page__welcome">
            <Sparkles size={28} />
            <h2>AI Assistant</h2>
            <p>Start a conversation, attach notes from the dock, and keep every thread organized here.</p>
            <button type="button" onClick={create}>
              <Plus size={15} /> New conversation
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
