import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, GitBranch, MoreHorizontal, Paperclip, RotateCcw, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react'
import AIComposer from './AIComposer'
import {
  editScopeInstruction,
  fetchAIProviders,
  loadAIStyle,
  loadEditScope,
  loadFallbackEnabled,
  loadPresets,
  saveEditScope,
  saveFallbackEnabled,
  loadAIEngine,
  saveAIEngine,
  savePresets,
  sendAIAction,
  sendAIChat,
  streamAIChat,
  type AIActionName,
  type AIContext,
  type AIHistoryMessage,
  type AIProvider,
  type AIPreset,
  type EditScope,
} from '../services/ai'
import { addNoteComment } from '../services/noteComments'
import { recordAIEdit } from '../services/aiEdits'
import { onAIStream } from '../services/aiStream'
import { cleanAIResponse, markdownToHtml } from '../utils/markdown'
import { sanitizeHtml } from '../utils/sanitize'
import { storeGet, storeSet } from '../services/localStore'

interface ReviewResult {
  provider: string
  model: string
  text: string
  error?: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  provider?: string
  model?: string
  error?: boolean
  prompt?: string
  action?: AIActionName
  reviews?: ReviewResult[]
  streaming?: boolean
  rating?: 'up' | 'down'
  meta?: Record<string, unknown>
}

interface Branch {
  id: string
  label: string
  createdAt: string
  messages: ChatMessage[]
}

interface Props {
  context?: AIContext | null
  currentHtml?: string
  onInsert: (html: string) => void
  onReplace: (html: string) => void
  onCreateNote: (title: string, contentHtml: string) => void
  storageKey?: string
  noteId?: string
  onMessagesChange?: (messages: ChatMessage[]) => void
  onOpenFullPage?: () => void
  contextExtras?: { title: string; content: string }[]
}

const STATE_KEY = 'manas-ai-panel:v2'
const BRANCHES_KEY = 'manas-ai-branches:v1'
const uid = () => `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

interface PersistedState {
  provider?: string
  model?: string
  includeContext?: boolean
  thinking?: boolean
  webSearch?: boolean
  messages?: ChatMessage[]
}

function loadState(key = STATE_KEY): PersistedState {
  try {
    const raw = storeGet(key)
    return raw ? (JSON.parse(raw) as PersistedState) : {}
  } catch {
    return {}
  }
}

function loadBranches(): Branch[] {
  try {
    const raw = storeGet(BRANCHES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function textList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v)).filter(Boolean)
  return []
}

const SLASH_ACTIONS: Record<string, AIActionName> = {
  summarize: 'summarize',
  summary: 'summarize',
  tasks: 'extract_tasks',
  'extract-tasks': 'extract_tasks',
  'action-items': 'extract_tasks',
  tags: 'tags',
  tag: 'tags',
  outline: 'outline',
  rewrite: 'rewrite',
  verify: 'verify',
  critique: 'critique',
}

export default function AIPanel({ context, currentHtml = '', onInsert, onReplace, onCreateNote, storageKey = STATE_KEY, noteId, onMessagesChange, onOpenFullPage, contextExtras }: Props) {
  const persisted = useMemo(() => loadState(storageKey), [storageKey])
  const engine = useMemo(loadAIEngine, [])
  const [providers, setProviders] = useState<AIProvider[]>([])
  const [provider, setProvider] = useState(engine.provider ?? persisted.provider ?? 'openai')
  const [model, setModel] = useState(engine.model ?? persisted.model ?? '')
  const [includeContext, setIncludeContext] = useState(persisted.includeContext ?? true)
  const [thinking, setThinking] = useState(persisted.thinking ?? false)
  const [webSearch, setWebSearch] = useState(persisted.webSearch ?? false)
  const [files, setFiles] = useState<{ name: string; text: string }[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const [editScope, setEditScope] = useState<EditScope>(loadEditScope)
  const [messages, setMessages] = useState<ChatMessage[]>(persisted.messages ?? [])
  const [draft, setDraft] = useState(() => {
    try {
      return storeGet(`${storageKey}:draft`) ?? ''
    } catch {
      return ''
    }
  })
  const [loading, setLoading] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [configError, setConfigError] = useState('')
  const [presets, setPresets] = useState<AIPreset[]>(loadPresets)
  const [fallback, setFallback] = useState(loadFallbackEnabled)
  const [branches, setBranches] = useState<Branch[]>(loadBranches)
  const [selectedBranch, setSelectedBranch] = useState('')
  const [comparing, setComparing] = useState(false)
  const streamingId = useRef<string | null>(null)
  const streamAbort = useRef<AbortController | null>(null)
  const streamAcc = useRef<Map<string, { assistantId: string; acc: string; raf: number | null }>>(new Map())
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [menuOpen])

  useEffect(() => {
    let cancelled = false
    fetchAIProviders()
      .then((list) => {
        if (cancelled) return
        setProviders(list)
        const preferred = list.find((p) => p.id === provider && p.available) ?? list.find((p) => p.available) ?? list[0]
        if (preferred) {
          setProvider(preferred.id)
          setModel((m) => (m && preferred.models.includes(m) ? m : preferred.models[0] || ''))
        }
      })
      .catch((err) => {
        if (!cancelled) setConfigError(errorText(err))
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    try {
      storeSet(storageKey, JSON.stringify({ provider, model, includeContext, thinking, webSearch, messages: messages.slice(-80) }))
      onMessagesChange?.(messages)
    } catch {
      /* ignore */
    }
  }, [provider, model, includeContext, thinking, webSearch, messages, storageKey])

  useEffect(() => {
    try {
      storeSet(`${storageKey}:draft`, draft)
    } catch {
      /* ignore */
    }
  }, [draft, storageKey])

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, loading])

  useEffect(() => {
    try {
      storeSet(BRANCHES_KEY, JSON.stringify(branches.slice(-20)))
    } catch {
      /* ignore */
    }
  }, [branches])

  useEffect(() => {
    if (provider && model) saveAIEngine(provider, model)
  }, [provider, model])

  const activeProvider = providers.find((p) => p.id === provider)
  const canSend = !loading && Boolean(provider && model) && Boolean(activeProvider?.available)
  const aiContext = includeContext && context?.content ? context : undefined

  const pushMessage = (msg: Omit<ChatMessage, 'id'>) => {
    const id = uid()
    setMessages((ms) => [...ms.slice(-80), { ...msg, id }])
    return id
  }

  const updateMessage = (id: string, patch: Partial<ChatMessage>) =>
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)))

  useEffect(() => onAIStream((e) => {
    if (e.type === 'start') {
      pushMessage({ role: 'user', text: e.user })
      const assistantId = pushMessage({ role: 'assistant', text: '', provider: e.provider, model: e.model, prompt: e.user, streaming: true })
      streamAcc.current.set(e.id, { assistantId, acc: '', raf: null })
      return
    }
    const s = streamAcc.current.get(e.id)
    if (!s) return
    const flush = () => {
      s.raf = null
      updateMessage(s.assistantId, { text: s.acc })
    }
    if (e.type === 'delta') {
      s.acc += e.delta
      if (s.raf == null) s.raf = window.requestAnimationFrame(flush)
    } else {
      if (s.raf != null) {
        window.cancelAnimationFrame(s.raf)
        s.raf = null
      }
      if (e.type === 'end') {
        updateMessage(s.assistantId, { text: e.text, provider: e.provider, model: e.model, streaming: false })
      } else if (e.type === 'error') {
        updateMessage(s.assistantId, { text: e.error, error: true, streaming: false })
      }
      streamAcc.current.delete(e.id)
    }
  }), [])

  const historyFor = (ms: ChatMessage[]): AIHistoryMessage[] =>
    ms.slice(-20).map((m) => ({ role: m.role, content: m.text }))

  const callChat = async (message: string, history: AIHistoryMessage[] = [], useStream = true, extra = '') => {
    const mode = [thinking ? 'Think step by step before answering.' : '', webSearch ? 'Use web search to verify current facts.' : ''].filter(Boolean).join('\n')
    const payload = {
      provider,
      model,
      message: [loadAIStyle(), `Edit scope: ${editScopeInstruction(editScope)}`, mode, extra, message].filter(Boolean).join('\n\n'),
      context: aiContext,
      history,
    }
    if (useStream) {
      let acc = ''
      const streamId = pushMessage({ role: 'assistant', text: '', provider, model, prompt: message })
      streamingId.current = streamId
      streamAbort.current = new AbortController()
      setStreaming(true)
      const result = await streamAIChat(payload, (delta) => {
        acc += delta
        updateMessage(streamId, { text: acc })
      }, streamAbort.current?.signal)
      streamingId.current = null
      streamAbort.current = null
      setStreaming(false)
      if (result.success) {
        updateMessage(streamId, { text: result.response ?? acc, provider: result.provider ?? provider, model: result.model ?? model })
        return result.response ?? acc
      }
      setMessages((ms) => ms.filter((m) => m.id !== streamId))
    }
    const result = await sendAIChat(payload)
    if (!result.success) throw new Error(result.error || 'AI request failed.')
    const text = result.response ?? ''
    pushMessage({ role: 'assistant', text, provider: result.provider ?? provider, model: result.model ?? model, prompt: message })
    return text
  }

  const runWithFallback = async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn()
    } catch (err) {
      if (!fallback) throw err
      const available = providers.filter((p) => p.available && p.models.length)
      const next = available.find((p) => p.id !== provider) ?? available[0]
      if (!next) throw err
      const prevProvider = provider
      const prevModel = model
      setProvider(next.id)
      setModel(next.models[0] ?? '')
      try {
        return await fn()
      } catch (secondErr) {
        setProvider(prevProvider)
        setModel(prevModel)
        throw secondErr
      }
    }
  }

  const send = async (raw?: string) => {
    const message = (raw ?? draft).trim()
    if (!message || loading) return
    if (!canSend) {
      pushMessage({ role: 'assistant', text: 'Choose an available provider and model first.', error: true })
      return
    }
    setDraft('')
    const slash = message.match(/^\/([a-z-]+)(?:\s+([\s\S]*))?$/i)
    if (slash) {
      const action = SLASH_ACTIONS[slash[1]!.toLowerCase()]
      if (action) {
        await runAction(action, slash[2] ?? '', message)
        return
      }
      if (slash[1]!.toLowerCase() === 'note') {
        await generateNote(slash[2] || message)
        return
      }
      if (slash[1]!.toLowerCase() === 'compare') {
        await compareModels(slash[2] || 'Compare approaches to this note.', message)
        return
      }
    }
    const history = historyFor(messages)
    const extra = [
      files.length ? `Attached files:\n${files.map((f) => `--- ${f.name} ---\n${f.text}`).join('\n\n')}` : '',
      (contextExtras ?? []).length ? `Attached notes:\n${contextExtras!.map((n) => `--- ${n.title} ---\n${n.content}`).join('\n\n')}` : '',
    ].filter(Boolean).join('\n\n')
    pushMessage({ role: 'user', text: message })
    setFiles([])
    setLoading(true)
    try {
      const reply = await runWithFallback(() => callChat(message, history, true, extra))
      if (reply.trim() && currentHtml) insertResponse(reply, { provider, model })
    } catch (err) {
      pushMessage({ role: 'assistant', text: errorText(err), error: true })
    } finally {
      setLoading(false)
    }
  }

  const runAction = async (action: AIActionName, instruction: string, rawMessage?: string) => {
    if (!canSend) {
      pushMessage({ role: 'assistant', text: 'Choose an available provider and model first.', error: true })
      return
    }
    const prompt = rawMessage ?? `/${action} ${instruction}`.trim()
    pushMessage({ role: 'user', text: prompt })
    setLoading(true)
    try {
      const result = await runWithFallback(() =>
        sendAIAction({
          provider,
          model,
          action,
          instruction: [loadAIStyle(), `Edit scope: ${editScopeInstruction(editScope)}`, instruction].filter(Boolean).join('\n'),
          context: aiContext,
        }),
      )
      if (!result.success) throw new Error(result.error || 'AI action failed.')
      const data = asRecord(result.data)
      let text = ''
      if (action === 'summarize') text = String(data.summary ?? data.text ?? JSON.stringify(data))
      else if (action === 'extract_tasks') {
        const tasks = Array.isArray(data.tasks) ? data.tasks : []
        text = tasks.length ? tasks.map((t) => `- ${asRecord(t).title ?? t}`).join('\n') : 'No tasks found.'
      } else if (action === 'tags') text = textList(data.tags).join(', ') || 'No tags found.'
      else if (action === 'outline') text = textList(data.outline).map((x) => `- ${x}`).join('\n') || 'No outline found.'
      else if (action === 'verify') {
        const claims = Array.isArray(data.claims) ? data.claims : []
        text = claims.length
          ? claims.map((c) => `- ${asRecord(c).claim ?? c}${asRecord(c).needsSource ? ' ⚠ needs source' : ''}`).join('\n')
          : 'No claims flagged.'
        if (noteId) {
          const body = (context?.content ?? '').toLowerCase()
          for (const c of claims.slice(0, 20)) {
            const rec = asRecord(c)
            const quote = String(rec.location || rec.claim || '').trim()
            if (quote && body.includes(quote.toLowerCase().slice(0, 60))) {
              addNoteComment(noteId, quote.slice(0, 300), `Verify: ${String(rec.claim ?? '')}`.slice(0, 500))
            }
          }
        }
      } else if (action === 'critique') {
        const comments = Array.isArray(data.comments) ? data.comments : []
        text = comments.length
          ? comments.map((c) => `- “${asRecord(c).quote ?? ''}” — ${asRecord(c).issue ?? ''}${asRecord(c).suggestion ? ` → ${asRecord(c).suggestion}` : ''}`).join('\n')
          : 'No issues found.'
        if (noteId) {
          const body = (context?.content ?? '').toLowerCase()
          for (const c of comments.slice(0, 20)) {
            const rec = asRecord(c)
            const quote = String(rec.quote || '').trim()
            if (quote && body.includes(quote.toLowerCase().slice(0, 60))) {
              addNoteComment(noteId, quote.slice(0, 300), `${String(rec.issue ?? '')}${rec.suggestion ? ` → ${String(rec.suggestion)}` : ''}`.slice(0, 500))
            }
          }
        }
      } else text = String(data.text ?? JSON.stringify(data))
      pushMessage({ role: 'assistant', text, provider: result.provider ?? provider, model: result.model ?? model, action, prompt, meta: data })
      if (action === 'rewrite' && text.trim() && currentHtml) {
        insertResponse(text, { provider: result.provider ?? provider, model: result.model ?? model }, 'replace')
      }
    } catch (err) {
      pushMessage({ role: 'assistant', text: errorText(err), error: true })
    } finally {
      setLoading(false)
    }
  }

  const insertResponse = (text: string, meta?: { provider?: string; model?: string }, mode: 'append' | 'replace' = 'append') => {
    const stamp = new Date().toISOString()
    const badge = `<div class="ai-badge" data-provider="${meta?.provider ?? provider}" data-model="${meta?.model ?? model}" data-time="${stamp}">AI · ${meta?.provider ?? provider} · ${meta?.model ?? model} · ${new Date(stamp).toLocaleString()}</div>`
    const section = `<section class="ai-generated">${badge}${markdownToHtml(cleanAIResponse(text))}</section>`
    const beforeHtml = currentHtml
    const afterHtml = mode === 'replace' ? section : `${currentHtml}${section}`
    // Auto-accept: apply immediately. The edit is recorded for "Undo AI edit".
    if (noteId) recordAIEdit(noteId, beforeHtml, afterHtml)
    if (mode === 'replace') onReplace(afterHtml)
    else onInsert(afterHtml.slice(beforeHtml.length))
  }


  const regenerate = async (msg: ChatMessage) => {
    const prompt = msg.prompt ?? msg.text
    if (!prompt || loading) return
    setLoading(true)
    try {
      const history = historyFor(messages.filter((m) => m.id !== msg.id))
      const response = await runWithFallback(() => sendAIChat({ provider: msg.provider ?? provider, model: msg.model ?? model, message: prompt, context: aiContext, history }))
      if (response.success && response.response) {
        pushMessage({ role: 'assistant', text: response.response, provider: response.provider ?? provider, model: response.model ?? model, prompt })
      } else {
        pushMessage({ role: 'assistant', text: response.error || 'Regenerate failed.', error: true })
      }
    } catch (err) {
      pushMessage({ role: 'assistant', text: errorText(err), error: true })
    } finally {
      setLoading(false)
    }
  }

  const saveBranch = () => {
    const label = window.prompt('Branch name', `Branch ${branches.length + 1}`)?.trim()
    if (!label) return
    setBranches((bs) => [...bs, { id: uid(), label, createdAt: new Date().toISOString(), messages: messages.slice(-80) }])
  }

  const loadBranch = (id: string) => {
    const branch = branches.find((b) => b.id === id)
    if (!branch) return
    setMessages(branch.messages)
    setSelectedBranch(id)
  }

  const applyPreset = (id: string) => {
    const preset = presets.find((p) => p.id === id)
    if (!preset) return
    setProvider(preset.provider)
    setModel(preset.model)
  }

  const saveCurrentPreset = () => {
    const name = window.prompt('Preset name', `${activeProvider?.label ?? provider} · ${model}`)?.trim()
    if (!name) return
    setPresets((ps) => {
      const next = [...ps.filter((p) => p.name !== name), { id: uid(), name, provider, model }]
      savePresets(next)
      return next
    })
  }

  const compareModels = async (message: string, rawMessage?: string) => {
    if (!canSend && !comparing) {
      pushMessage({ role: 'assistant', text: 'Choose an available provider and model first.', error: true })
      return
    }
    const prompt = rawMessage ?? message
    const targets = providers
      .filter((p) => p.available && p.models.length)
      .flatMap((p) => p.models.slice(0, 1).map((m) => ({ provider: p.id, model: m, label: `${p.label} · ${m}` })))
      .slice(0, 3)
    if (!targets.length) {
      pushMessage({ role: 'assistant', text: 'No available models to compare.', error: true })
      return
    }
    pushMessage({ role: 'user', text: prompt })
    setComparing(true)
    setLoading(true)
    try {
      const results = await Promise.all(
        targets.map(async (t) => {
          try {
            const res = await sendAIChat({ provider: t.provider, model: t.model, message: prompt, context: aiContext, history: historyFor(messages) })
            return { provider: t.provider, model: t.model, text: res.response ?? '', error: res.success ? undefined : res.error }
          } catch (err) {
            return { provider: t.provider, model: t.model, text: '', error: errorText(err) }
          }
        }),
      )
      pushMessage({ role: 'assistant', text: 'Model comparison', provider: 'compare', model: '', reviews: results, prompt })
    } finally {
      setComparing(false)
      setLoading(false)
    }
  }

  const generateNote = async (topicArg?: string) => {
    const topic = (topicArg ?? draft).trim() || 'Untitled idea'
    if (!canSend) {
      pushMessage({ role: 'assistant', text: 'Choose an available provider and model first.', error: true })
      return
    }
    setDraft('')
    setLoading(true)
    try {
      const response = await runWithFallback(() =>
        sendAIChat({
          provider,
          model,
          message: `Create a new note about: ${topic}\n\nStart with a concise title on the first line, then a blank line, then the note body in Markdown.`,
          context: undefined,
          history: [],
        }),
      )
      if (!response.success) throw new Error(response.error || 'AI request failed.')
      const text = response.response ?? ''
      const lines = text.replace(/\r\n/g, '\n').split('\n')
      const titleLine = lines.find((line) => line.trim()) ?? 'AI note'
      const title = titleLine.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim() || 'AI note'
      const rawBody = lines.slice(lines.indexOf(titleLine) + 1).join('\n').trim() || text
      const body = cleanAIResponse(rawBody) || rawBody
      onCreateNote(title, markdownToHtml(body))
      pushMessage({ role: 'assistant', text: `Created a new note: ${title}`, provider: response.provider ?? provider, model: response.model ?? model })
    } catch (err) {
      pushMessage({ role: 'assistant', text: errorText(err), error: true })
    } finally {
      setLoading(false)
    }
  }

  const copyLast = () => {
    const last = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error && m.text.trim())
    if (last) void navigator.clipboard?.writeText(last.text)
  }

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return
    const next = [...files]
    for (const f of Array.from(list)) {
      const ok = f.type.startsWith('text') || /\.(md|txt|json|csv|log|ts|tsx|js|jsx|py|html|css)$/i.test(f.name)
      if (!ok || f.size > 400_000) continue
      try {
        next.push({ name: f.name, text: await f.text() })
      } catch {
        /* skip unreadable file */
      }
    }
    setFiles(next.slice(-8))
  }

  return (
    <div className="ai-panel">
      <div className="ai-head">
        <div className="ai-head__title">
          <Sparkles size={16} />
          <div>
            <strong>Assistant</strong>
            {activeProvider ? (
              <>
                <span className="ai-head__row">{activeProvider.label}</span>
                {model && <span className="ai-head__row ai-head__row--model">{model}</span>}
              </>
            ) : (
              <span>No engine selected</span>
            )}
          </div>
        </div>
        <div className="ai-head__actions">
          <div className="ai-menu-wrap" ref={menuRef}>
            <button type="button" className="ai-icon-btn" onClick={() => setMenuOpen((v) => !v)} aria-label="Assistant options" aria-expanded={menuOpen}>
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="ai-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setMessages([]) }} disabled={!messages.length}>
                  <RotateCcw size={14} /> New chat
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); saveBranch() }} disabled={!messages.length} title="Save this conversation as a branch">
                  <GitBranch size={14} /> Save branch
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); copyLast() }} disabled={!messages.some((m) => m.role === 'assistant' && !m.error && m.text.trim())}>
                  <Copy size={14} /> Copy last reply
                </button>
                <div className="ai-menu__sep" />
                <button type="button" role="menuitem" className={includeContext ? 'on' : ''} onClick={() => { setMenuOpen(false); setIncludeContext((v) => !v) }} disabled={!context?.content} title={context?.content ? 'Include current note as context' : 'Open a note to include context'}>
                  Context {includeContext ? 'on' : 'off'}
                </button>
                <button type="button" role="menuitem" className={fallback ? 'on' : ''} onClick={() => { setMenuOpen(false); const next = !fallback; setFallback(next); saveFallbackEnabled(next) }} title="Automatically try the next available provider if the selected one fails">
                  Fallback {fallback ? 'on' : 'off'}
                </button>
                <button type="button" role="menuitem" className={thinking ? 'on' : ''} onClick={() => { setMenuOpen(false); setThinking((v) => !v) }}>
                  Thinking {thinking ? 'on' : 'off'}
                </button>
                <button type="button" role="menuitem" className={webSearch ? 'on' : ''} onClick={() => { setMenuOpen(false); setWebSearch((v) => !v) }}>
                  Web search {webSearch ? 'on' : 'off'}
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); saveCurrentPreset() }}>
                  Save preset
                </button>
                {onOpenFullPage && (
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenFullPage() }}>
                    <Sparkles size={14} /> Open AI page
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="ai-meta-row">
        {activeProvider?.health && (
          <span className={`ai-health${activeProvider.health.ok ? ' ai-health--ok' : ' ai-health--bad'}`} title={activeProvider.health.detail}>
            {activeProvider.label} · {activeProvider.health.latencyMs}ms{activeProvider.health.ok ? '' : ' · degraded'}
          </span>
        )}
        {presets.length > 0 && (
          <select className="ai-select ai-select--sm" value="" onChange={(e) => applyPreset(e.target.value)} aria-label="AI presets">
            <option value="">Presets…</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        )}
        <select
          className="ai-select ai-select--sm"
          value={editScope}
          onChange={(e) => {
            const next = e.target.value as EditScope
            setEditScope(next)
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
        <button type="button" className="ai-chip ai-chip--sm" onClick={saveCurrentPreset}>Save preset</button>
        <button type="button" className="ai-chip ai-chip--sm" onClick={() => fileRef.current?.click()} title="Attach text files">
          <Paperclip size={12} /> Attach
        </button>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => { void handleFiles(e.target.files); e.target.value = '' }} />
        {branches.length > 0 && (
          <select className="ai-select ai-select--sm" value={selectedBranch} onChange={(e) => loadBranch(e.target.value)} aria-label="AI branches">
            <option value="">Branches…</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        )}
      </div>

      {configError && <p className="ai-error">{configError}</p>}
      {activeProvider && !activeProvider.available && (
        <p className="ai-error">{activeProvider.label} is unavailable{activeProvider.error ? `: ${activeProvider.error}` : '.'}</p>
      )}


      <div className="ai-log" ref={logRef}>
        {!messages.length && (
          <p className="dock-empty">Ask, use /summarize /tasks /tags /outline /rewrite /note /compare, or pick a chip below.</p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`dock-msg dock-msg--${m.role}${m.error ? ' dock-msg--error' : ''}${m.streaming ? ' dock-msg--streaming' : ''}`}>
            <span>
              {m.role === 'user' ? 'You' : m.provider === 'compare' ? 'Compare' : `AI${m.model ? ` · ${m.model}` : ''}`}
            </span>
            {m.reviews ? (
              <div className="ai-reviews">
                {m.reviews.map((r) => (
                  <div key={`${r.provider}-${r.model}`} className="ai-review">
                    <strong>{r.provider} · {r.model}</strong>
                    {r.error ? <p className="ai-error">{r.error}</p> : <p>{r.text}</p>}
                    {!r.error && (
                      <button type="button" className="ai-insert" onClick={() => insertResponse(r.text, r)}>Use this</button>
                    )}
                  </div>
                ))}
              </div>
            ) : m.role === 'assistant' ? (
              <div className="ai-msg-md" dangerouslySetInnerHTML={{ __html: sanitizeHtml(markdownToHtml(m.text)) }} />
            ) : (
              <p>{m.text}</p>
            )}
            {!m.reviews && (
              <div className="ai-msg-actions">
                <button
                  type="button"
                  className="ai-icon-btn"
                  title="Copy"
                  aria-label="Copy message"
                  onClick={(e) => {
                    void navigator.clipboard?.writeText(m.text)
                    const btn = e.currentTarget
                    btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
                    btn.classList.add('ai-icon-btn--ok')
                    setTimeout(() => {
                      btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>'
                      btn.classList.remove('ai-icon-btn--ok')
                    }, 1200)
                  }}
                >
                  <Copy size={13} />
                </button>
                {m.role === 'assistant' && !m.error && (
                  <>
                    <button
                      type="button"
                      className={`ai-icon-btn${m.rating === 'up' ? ' ai-icon-btn--on' : ''}`}
                      title="Good response"
                      onClick={() => updateMessage(m.id, { rating: m.rating === 'up' ? undefined : 'up' })}
                    >
                      <ThumbsUp size={12} />
                    </button>
                    <button
                      type="button"
                      className={`ai-icon-btn${m.rating === 'down' ? ' ai-icon-btn--on' : ''}`}
                      title="Bad response"
                      onClick={() => updateMessage(m.id, { rating: m.rating === 'down' ? undefined : 'down' })}
                    >
                      <ThumbsDown size={12} />
                    </button>
                  </>
                )}
                {m.role === 'assistant' && !m.error && context?.content && <button type="button" className="ai-insert" onClick={() => insertResponse(m.text, m)}>Diff & insert</button>}
                {m.role === 'assistant' && !m.error && context?.content && (
                  <button
                    type="button"
                    className="ai-insert"
                    title="Insert at cursor"
                    onClick={() => {
                      const stamp = new Date().toISOString()
                      const badge = `<div class="ai-badge" data-provider="${m.provider ?? provider}" data-model="${m.model ?? model}" data-time="${stamp}">AI · ${m.provider ?? provider} · ${m.model ?? model} · ${new Date(stamp).toLocaleString()}</div>`
                      window.dispatchEvent(new CustomEvent('ai-insert-at-cursor', { detail: `<section class="ai-generated">${badge}${markdownToHtml(cleanAIResponse(m.text))}</section>` }))
                    }}
                  >
                    At cursor
                  </button>
                )}
                {m.role === 'assistant' && !m.error && <button type="button" className="ai-insert" onClick={() => regenerate(m)} disabled={loading}>Regenerate</button>}
                <button
                  type="button"
                  className="ai-icon-btn ai-icon-btn--danger"
                  title="Delete message"
                  aria-label="Delete message"
                  onClick={() => setMessages((ms) => ms.filter((x) => x.id !== m.id))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
          </div>
        ))}
        {loading && !streaming && <div className="dock-msg dock-msg--assistant"><span>AI</span><p>Thinking…</p></div>}
      </div>

      {(files.length > 0 || (contextExtras?.length ?? 0) > 0) && (
        <div className="ai-attach-row">
          {contextExtras?.map((n, i) => (
            <span key={`n-${i}`} className="ai-file-chip" title={n.content.slice(0, 200)}>
              <Paperclip size={11} /> {n.title}
            </span>
          ))}
          {files.map((f, i) => (
            <span key={`f-${i}`} className="ai-file-chip">
              {f.name}
              <button type="button" onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="ai-composer-wrap">
        <AIComposer value={draft} disabled={!canSend && !comparing} onChange={setDraft} onSubmit={() => send()} />
        {streaming && (
          <button
            type="button"
            className="ai-stop"
            onClick={() => streamAbort.current?.abort()}
            aria-label="Stop generating"
            title="Stop generating"
          >
            ■
          </button>
        )}
      </div>
    </div>
  )
}
