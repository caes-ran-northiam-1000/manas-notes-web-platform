import { useEffect, useMemo, useState } from 'react'
import { SendHorizonal } from 'lucide-react'
import { editScopeInstruction, fetchAIProviders, loadAIStyle, loadEditScope, saveEditScope, sendAIChat, type AIProvider, type EditScope } from '../services/ai'
import type { BoardState, TaskItem } from '../data/tasks'
import { storeGet, storeSet } from '../services/localStore'

interface Props {
  board: BoardState
  onBoardChange: React.Dispatch<React.SetStateAction<BoardState>>
}

type TaskOp =
  | { type: 'add'; title: string; sectionId?: string; dueDate?: string; priority?: TaskItem['priority']; tag?: string; assignee?: string; description?: string }
  | { type: 'update' | 'move'; id?: string; titleMatch?: string; patch?: Partial<TaskItem>; sectionId?: string }
  | { type: 'complete' | 'delete'; id?: string; titleMatch?: string }

const STATE_KEY = 'manas-ai-panel:v2'

function loadPersisted(): { provider?: string; model?: string } {
  try {
    const raw = storeGet(STATE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function boardSummary(board: BoardState): string {
  const sections = board.sections.map((s) => ({ id: s.id, title: s.title })).slice(0, 20)
  const tasks = board.tasks
    .filter((t) => !t.trashed)
    .slice(0, 120)
    .map((t) => ({
      id: t.id,
      title: t.title,
      sectionId: t.sectionId,
      done: Boolean(t.done),
      dueDate: t.dueDate,
      priority: t.priority,
      tag: t.tag,
      assignee: t.assignee,
    }))
  return JSON.stringify({ sections, tasks })
}

function parseOps(text: string): TaskOp[] {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as { ops?: TaskOp[] }
    return Array.isArray(parsed.ops) ? parsed.ops.slice(0, 30) : []
  } catch {
    return []
  }
}

const findTask = (tasks: TaskItem[], op: { id?: string; titleMatch?: string }) =>
  tasks.find((t) => (op.id && t.id === op.id) || (op.titleMatch && t.title.toLowerCase().includes(op.titleMatch.toLowerCase())))

export default function TaskAIComposer({ board, onBoardChange }: Props) {
  const [providers, setProviders] = useState<AIProvider[]>([])
  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState('')
  const [scope, setScope] = useState<EditScope>(loadEditScope)

  const activeProvider = useMemo(() => providers.find((p) => p.id === provider), [providers, provider])

  useEffect(() => {
    let cancelled = false
    fetchAIProviders()
      .then((list) => {
        if (cancelled) return
        setProviders(list)
        const persisted = loadPersisted()
        const preferred = list.find((p) => p.id === persisted.provider && p.available) ?? list.find((p) => p.available) ?? list[0]
        if (preferred) {
          setProvider(preferred.id)
          setModel((m) => (m && preferred.models.includes(m) ? m : preferred.models[0] || ''))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!provider || !activeProvider) return
    setModel((m) => (m && activeProvider.models.includes(m) ? m : activeProvider.models[0] || ''))
  }, [provider, activeProvider])

  const canSend = !loading && Boolean(provider && model && activeProvider?.available)

  const submit = async () => {
    const command = draft.trim()
    if (!command || !canSend) return
    setDraft('')
    setError('')
    setResult('')
    setLoading(true)
    const prompt = [
      loadAIStyle(),
      `Edit scope: ${editScopeInstruction(scope)}`,
      'You are a task-board assistant. Convert the user command into task operations.',
      'Return ONLY JSON: {"ops":[...]} with no markdown.',
      'Allowed ops:',
      '- {"type":"add","title":"...","sectionId":"optional","dueDate":"YYYY-MM-DD","priority":"low|medium|high","tag":"...","assignee":"...","description":"..."}',
      '- {"type":"update","id":"task id or omit","titleMatch":"substring","patch":{"title":"...","done":false,"sectionId":"...","dueDate":"YYYY-MM-DD","priority":"...","tag":"...","assignee":"...","description":"..."}}',
      '- {"type":"move","id":"task id","sectionId":"target section id"}',
      '- {"type":"complete","id":"task id or omit","titleMatch":"substring"}',
      '- {"type":"delete","id":"task id or omit","titleMatch":"substring"}',
      'Use only section ids and task ids from the board JSON. If unsure, prefer add.',
      `Board JSON:\n${boardSummary(board)}`,
      `User command:\n${command}`,
    ].join('\n\n')
    try {
      const res = await sendAIChat({ provider, model, message: prompt, history: [] })
      if (!res.success) throw new Error(res.error || 'AI request failed.')
      const ops = parseOps(res.response ?? '')
      if (!ops.length) throw new Error('AI did not return task operations.')
      let applied = 0
      onBoardChange((b) => {
        const sections = new Set(b.sections.map((s) => s.id))
        const tasks = b.tasks.map((t) => ({ ...t }))
        for (const op of ops) {
          if (op.type === 'add') {
            if (op.title) {
              tasks.push({
                id: `ai-${Date.now().toString(36)}-${applied}`,
                title: op.title,
                sectionId: op.sectionId && sections.has(op.sectionId) ? op.sectionId : b.sections[0]?.id ?? 'open',
                done: false,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                dueDate: op.dueDate,
                priority: op.priority,
                tag: op.tag,
                assignee: op.assignee,
                description: op.description,
              })
              applied++
            }
            continue
          }
          const target = findTask(tasks, op)
          if (!target) continue
          if (op.type === 'complete') {
            target.done = true
            target.doneAt = Date.now()
            target.updatedAt = Date.now()
            applied++
          } else if (op.type === 'delete') {
            target.trashed = true
            target.trashedAt = Date.now()
            target.doneAt = undefined
            target.updatedAt = Date.now()
            applied++
          } else if (op.type === 'move' && op.sectionId && sections.has(op.sectionId)) {
            target.sectionId = op.sectionId
            target.updatedAt = Date.now()
            applied++
          } else if (op.type === 'update' && op.patch) {
            const patch = { ...op.patch }
            if (patch.sectionId && !sections.has(patch.sectionId)) delete patch.sectionId
            Object.assign(target, patch, { updatedAt: Date.now() })
            applied++
          }
        }
        return { ...b, tasks }
      })
      setResult(`Applied ${applied} task operation${applied === 1 ? '' : 's'}.`)
      try {
        const raw = storeGet(STATE_KEY)
        const parsed = raw ? JSON.parse(raw) : {}
        const messages = Array.isArray(parsed.messages) ? parsed.messages : []
        const now = Date.now().toString(36)
        messages.push(
          { id: `task-u-${now}`, role: 'user', text: `Tasks: ${command}` },
          { id: `task-a-${now}`, role: 'assistant', text: res.response ?? '', provider: res.provider ?? provider, model: res.model ?? model },
        )
        storeSet(STATE_KEY, JSON.stringify({ ...parsed, messages: messages.slice(-80) }))
      } catch {
        /* ignore */
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="eai task-ai">
      {error && <p className="eai-error">{error}</p>}
      {result && <p className="eai-result">{result}</p>}
      <div className="eai-box">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void submit()
            }
          }}
          placeholder={providers.length ? 'Command tasks: add, move, complete, update…' : 'Loading AI providers…'}
          rows={2}
        />
        <div className="eai-foot">
          <select
            className="eai-select"
            value={scope}
            onChange={(e) => {
              const next = e.target.value as EditScope
              setScope(next)
              saveEditScope(next)
            }}
            aria-label="Edit scope"
            title="Edit scope"
          >
            <option value="flag">Flag</option>
            <option value="light">Light</option>
            <option value="moderate">Moderate</option>
            <option value="heavy">Heavy</option>
          </select>
          <select className="eai-select" value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="AI provider">
            {providers.map((p) => (
              <option key={p.id} value={p.id} disabled={!p.available}>{p.label}{p.available ? '' : ' · unavailable'}</option>
            ))}
          </select>
          <select className="eai-select eai-select--model" value={model} onChange={(e) => setModel(e.target.value)} aria-label="AI model">
            {(activeProvider?.models ?? []).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button type="button" className="eai-send" onClick={() => void submit()} disabled={!canSend} aria-label="Send task command">
            <SendHorizonal size={17} />
          </button>
        </div>
      </div>
    </div>
  )
}
