import { useEffect, useRef, useState } from 'react'
import { FileText, Plus, ListTodo, Sparkles, Trash2 } from 'lucide-react'
import type { BoardState } from '../data/tasks'
import { fetchAIProviders, sendAIChat } from '../services/ai'
import { cleanAIResponse, markdownToHtml } from '../utils/markdown'
import { sanitizeHtml } from '../utils/sanitize'
import { storeGet, storeSet } from '../services/localStore'

interface Doc {
  id: string
  title: string
  contentHtml: string
  updatedAt: number
}

export const DOCS_KEY = 'meister-docs:v1'
const uid = () => `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const TEMPLATES: { name: string; desc: string; html: string }[] = [
  {
    name: 'Blank document',
    desc: 'Start from scratch',
    html: '<h2>Document title</h2><p>Start writing…</p><ul><li>- [ ] Turn checklist items into tasks</li></ul>',
  },
  {
    name: 'Kanban board',
    desc: 'Workflow columns &amp; WIP limits',
    html: `<h2>Kanban board</h2><p>Visualize work-in-progress across columns.</p><h3>To Do</h3><ul><li>- [ ] Backlog refinement</li><li>- [ ] Prioritize sprint items</li></ul><h3>In Progress</h3><ul><li>- [ ] Design review</li></ul><h3>Done</h3><ul><li>- [ ] Kickoff meeting</li></ul>`,
  },
  {
    name: 'Agile sprint',
    desc: 'Sprint goal, ceremonies &amp; risks',
    html: `<h2>Sprint plan</h2><p><strong>Sprint goal:</strong> ship the documents feature.</p><h3>Scope</h3><ul><li>- [ ] Doc list &amp; editor</li><li>- [ ] Task extraction</li><li>- [ ] Templates</li></ul><h3>Risks</h3><ul><li>Review bandwidth</li></ul>`,
  },
  {
    name: 'Resource plan',
    desc: 'Who owns what this cycle',
    html: `<h2>Resource plan</h2><table><tbody><tr><td>Northiam</td><td>Frontend</td><td>40%</td></tr><tr><td>Alex</td><td>Backend</td><td>60%</td></tr></tbody></table>`,
  },
]

function loadDocs(): Doc[] {
  try {
    const raw = storeGet(DOCS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Doc[]
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    /* ignore */
  }
  return [
    {
      id: 'welcome',
      title: 'Project brief',
      contentHtml:
        '<h2>Project brief</h2><p>Welcome to the project docs. Everything the team needs, in one place.</p><ul><li>- [ ] Collect requirements</li><li>- [ ] Draft technical spec</li></ul>',
      updatedAt: Date.now(),
    },
  ]
}

interface Props {
  board: BoardState
  onBoardChange: React.Dispatch<React.SetStateAction<BoardState>>
  focusDocId?: string
}

export default function DocsPanel({ board, onBoardChange, focusDocId }: Props) {
  const [docs, setDocs] = useState<Doc[]>(loadDocs)
  const [activeId, setActiveId] = useState(() => docs[0]?.id ?? '')
  const [tplOpen, setTplOpen] = useState(false)
  const [flash, setFlash] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const appliedFocusRef = useRef<string | null>(focusDocId ?? null)

  const active = docs.find((d) => d.id === activeId) ?? docs[0]

  useEffect(() => {
    try {
      storeSet(DOCS_KEY, JSON.stringify(docs))
    } catch {
      /* ignore */
    }
  }, [docs])

  useEffect(() => {
    if (!focusDocId || focusDocId === appliedFocusRef.current) return
    appliedFocusRef.current = focusDocId
    if (docs.some((d) => d.id === focusDocId)) setActiveId(focusDocId)
  }, [focusDocId, docs])

  const updateActive = (patch: Partial<Doc>) =>
    setDocs((ds) => ds.map((d) => (d.id === active?.id ? { ...d, ...patch, updatedAt: Date.now() } : d)))

  const newDoc = (html: string) => {
    const doc: Doc = { id: uid(), title: 'Untitled document', contentHtml: html, updatedAt: Date.now() }
    setDocs((ds) => [doc, ...ds])
    setActiveId(doc.id)
    setTplOpen(false)
    setTimeout(() => titleRef.current?.select(), 0)
  }

  const deleteDoc = (id: string) => {
    setDocs((ds) => {
      const next = ds.filter((d) => d.id !== id)
      if (id === activeId) setActiveId(next[0]?.id ?? '')
      return next
    })
  }

  // Extract "- [ ] item" checklist lines into board tasks.
  const createTasksFromDoc = () => {
    if (!active || !bodyRef.current) return
    const text = bodyRef.current.innerText
    const items = text
      .split('\n')
      .map((l) => l.replace(/^[-*•\s]*\[\s?\]\s*/, '').trim())
      .filter((l, i, arr) => arr.indexOf(l) === i)
      .filter((l) => l.length > 2 && /\[\s?\]/.test(text.split('\n').find((x) => x.includes(l)) ?? ''))
    if (!items.length) {
      setFlash('No "- [ ]" checklist items found in this document.')
      setTimeout(() => setFlash(''), 2500)
      return
    }
    const sectionId = board.sections[0]?.id ?? 'open'
    onBoardChange((b) => ({
      ...b,
      tasks: [
        ...b.tasks,
        ...items.map((title) => ({
          id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          sectionId,
        })),
      ],
    }))
    setFlash(`Added ${items.length} task${items.length === 1 ? '' : 's'} to “${board.sections[0]?.title ?? 'Open'}”`)
    setTimeout(() => setFlash(''), 3000)
  }

  const summarizeWithAI = async () => {
    if (!active || aiBusy) return
    setAiBusy(true)
    try {
      const providers = await fetchAIProviders()
      let persisted: { provider?: string; model?: string } = {}
      try {
        persisted = JSON.parse(storeGet('manas-ai-panel:v2') || '{}')
      } catch {
        /* ignore */
      }
      const provider = providers.find((p) => p.id === persisted.provider && p.available) ?? providers.find((p) => p.available)
      const model = provider?.models.includes(persisted.model ?? '') ? persisted.model : provider?.models[0]
      if (!provider || !model) throw new Error('No AI provider available.')
      const text = bodyRef.current?.innerText ?? active.contentHtml.replace(/<[^>]*>/g, ' ')
      const res = await sendAIChat({
        provider: provider.id,
        model,
        message: `Summarize this document in Markdown with key points and action items.\n\nTitle: ${active.title}\n\n${text.slice(0, 30000)}`,
        history: [],
      })
      if (!res.success) throw new Error(res.error || 'AI request failed.')
      updateActive({ contentHtml: `${active.contentHtml}<h3>AI summary</h3>${markdownToHtml(cleanAIResponse(res.response ?? ''))}` })
      setFlash('AI summary added.')
      setTimeout(() => setFlash(''), 2500)
    } catch (err) {
      setFlash(err instanceof Error ? err.message : String(err))
      setTimeout(() => setFlash(''), 3500)
    } finally {
      setAiBusy(false)
    }
  }

  return (
    <div className="docs-panel">
      <div className="docs-list">
        <div className="docs-list__head">
          <span>Documents</span>
          <div className="docs-list__actions">
            <div className="docs-tpl-wrap">
              <button
                type="button"
                className="docs-icon-btn docs-icon-btn--primary"
                aria-label="New document"
                onClick={() => setTplOpen((v) => !v)}
              >
                <Plus size={16} />
              </button>
              {tplOpen && (
                <div className="docs-tpl-menu">
                  {TEMPLATES.map((t) => (
                    <button key={t.name} type="button" onClick={() => newDoc(t.html)}>
                      <strong>{t.name}</strong>
                      <small dangerouslySetInnerHTML={{ __html: sanitizeHtml(t.desc) }} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="docs-items">
          {docs.map((d) => (
            <div
              key={d.id}
              className={`docs-item${d.id === active?.id ? ' docs-item--active' : ''}`}
            >
              <button type="button" className="docs-item__main" onClick={() => setActiveId(d.id)}>
                <FileText size={16} />
                <span>{d.title}</span>
              </button>
              <button
                type="button"
                className="docs-item__del"
                aria-label="Delete document"
                onClick={() => deleteDoc(d.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="docs-editor">
        {active ? (
          <>
            <div className="docs-editor__bar">
              <span className="docs-meta">
                Edited {new Date(active.updatedAt).toLocaleDateString()}
              </span>
              <button type="button" className="docs-tasks-btn" onClick={createTasksFromDoc}>
                <ListTodo size={16} /> Create tasks from doc
              </button>
              <button type="button" className="docs-tasks-btn" onClick={() => void summarizeWithAI()} disabled={aiBusy}>
                <Sparkles size={16} /> {aiBusy ? 'Summarizing…' : 'AI summary'}
              </button>
              {flash && <span className="docs-flash">{flash}</span>}
            </div>
            <input
              ref={titleRef}
              className="docs-title"
              value={active.title}
              onChange={(e) => updateActive({ title: e.target.value })}
              placeholder="Untitled document"
            />
            <div
              ref={bodyRef}
              className="editor-body docs-body"
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => updateActive({ contentHtml: sanitizeHtml(e.currentTarget.innerHTML) })}
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(active.contentHtml) }}
            />
          </>
        ) : (
          <div className="docs-empty">
            <FileText size={40} strokeWidth={1.2} />
            <p>No documents yet — create one from a template.</p>
          </div>
        )}
      </div>
    </div>
  )
}
