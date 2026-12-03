import { useEffect, useMemo, useState } from 'react'
import { SendHorizonal, Sparkles, TextCursorInput } from 'lucide-react'
import {
  editScopeInstruction,
  fetchAIProviders,
  loadAIEngine,
  loadAIStyle,
  loadEditScope,
  onAIEngineChange,
  streamAIChat,
  type AIProvider,
} from '../services/ai'
import type { NoteComment } from '../services/noteComments'
import { emitAIStream } from '../services/aiStream'
import { cleanAIResponse, markdownToHtml } from '../utils/markdown'

export interface SuggestedEdit {
  id: string
  html: string
  snippet: string
}

interface Props {
  noteTitle: string
  comments?: NoteComment[]
  getText: () => string
  getSelection: () => string
  onBeginEdit: (id: string, mode?: 'append' | 'replace') => void
  onUpdateEdit: (id: string, html: string) => void
  onFinishEdit: (edit: SuggestedEdit) => void
  onCancelEdit: (id: string) => void
  onLog: (user: string, assistant: string, provider: string, model: string) => void
}

const STATE_KEY = 'meister-ai-panel:v2'
const uid = () => `edit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

interface PersistedAI {
  provider?: string
  model?: string
}

function loadPersisted(): PersistedAI {
  try {
    const raw = localStorage.getItem(STATE_KEY)
    return raw ? (JSON.parse(raw) as PersistedAI) : {}
  } catch {
    return {}
  }
}

export default function EditorAIComposer({ noteTitle, comments = [], getText, getSelection, onBeginEdit, onUpdateEdit, onFinishEdit, onCancelEdit, onLog }: Props) {
  const [providers, setProviders] = useState<AIProvider[]>([])
  const [provider, setProvider] = useState('')
  const [model, setModel] = useState('')
  const [draft, setDraft] = useState('')
  const [attached, setAttached] = useState('')
  const [selection, setSelection] = useState('')
  const [loading, setLoading] = useState(false)
  const [streamText, setStreamText] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [collapsed, setCollapsed] = useState(false)

  const activeProvider = useMemo(() => providers.find((p) => p.id === provider), [providers, provider])

  useEffect(() => {
    let cancelled = false
    fetchAIProviders()
      .then((list) => {
        if (cancelled) return
        setProviders(list)
        const engine = loadAIEngine()
        const persisted = loadPersisted()
        const preferred = list.find((p) => p.id === engine.provider && p.available) ?? list.find((p) => p.id === persisted.provider && p.available) ?? list.find((p) => p.available) ?? list[0]
        if (preferred) {
          setProvider(preferred.id)
          setModel((m) => (engine.model && preferred.models.includes(engine.model) ? engine.model : m && preferred.models.includes(m) ? m : preferred.models[0] || ''))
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

  useEffect(() => onAIEngineChange(() => {
    const engine = loadAIEngine()
    if (engine.provider) setProvider(engine.provider)
    if (engine.model) setModel(engine.model)
  }), [])

  useEffect(() => {
    const update = () => setSelection(getSelection())
    update()
    const t = setInterval(update, 800)
    document.addEventListener('selectionchange', update)
    return () => {
      clearInterval(t)
      document.removeEventListener('selectionchange', update)
    }
  }, [getSelection])

  const canSend = !loading && Boolean(provider && model && activeProvider?.available)
  const openComments = useMemo(() => comments.filter((c) => !c.resolved), [comments])

  const submit = async (messageOverride?: string) => {
    const message = (messageOverride ?? draft).trim()
    if (!message || !canSend) return
    if (!messageOverride) setDraft('')
    setError('')
    setLoading(true)
    setStreamText('')
    const contextText = getText().slice(0, 24000)
    const sel = attached || selection || getSelection()
    const payloadMessage = [
      loadAIStyle(),
      `Edit scope: ${editScopeInstruction(loadEditScope())}`,
      'You are a note editor. Return ONLY the final content to insert into the note.',
      'Do not include analysis, plans, outlines, topic summaries, constraints, self-checks, explanations, or the user request itself.',
      'Start directly with the insertable content. Use Markdown only.',
      sel ? 'The selected text is the target. Return only the replacement for that selection unless the user asks for the whole page.' : 'The whole page is the target unless the user specifies otherwise.',
      message,
      sel ? `Selected text:\n${sel.slice(0, 4000)}` : '',
      `Current page title: ${noteTitle || 'Untitled'}`,
      openComments.length ? `Open comments to respect:\n${openComments.slice(0, 12).map((c) => `- ${c.quote ? `“${c.quote.slice(0, 120)}” — ` : ''}${c.text}`).join('\n')}` : '',
      `Current page content:\n${contextText}`,
      'If the user asks for more, continue the note with new finished sections—never a plan or checklist.',
    ].filter(Boolean).join('\n\n')
    let editId = ''
    let streamed = ''
    let lastPaint = 0
    try {
      editId = uid()
      emitAIStream({ type: 'start', id: editId, user: message, provider, model })
      onBeginEdit(editId)
      const res = await streamAIChat({ provider, model, message: payloadMessage, history: [] }, (delta) => {
        streamed += delta
        setStreamText(streamed)
        emitAIStream({ type: 'delta', id: editId, delta })
        const now = Date.now()
        if (now - lastPaint > 50 || delta.includes('\n')) {
          lastPaint = now
          onUpdateEdit(editId, markdownToHtml(cleanAIResponse(streamed)))
        }
      })
      if (!res.success) throw new Error(res.error || 'AI request failed.')
      const text = cleanAIResponse(streamed || res.response || '')
      if (!text.trim()) throw new Error('AI returned an empty response.')
      const html = markdownToHtml(text)
      onUpdateEdit(editId, html)
      onFinishEdit({ id: editId, html, snippet: text.replace(/[#>*_`\-]/g, '').slice(0, 90) })
      onLog(message, text, res.provider ?? provider, res.model ?? model)
      emitAIStream({ type: 'end', id: editId, text, provider: res.provider ?? provider, model: res.model ?? model })
    } catch (err) {
      if (editId) {
        emitAIStream({ type: 'error', id: editId, error: err instanceof Error ? err.message : String(err) })
        onCancelEdit(editId)
      }
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
      setStreamText(null)
    }
  }

  if (collapsed) {
    return (
      <div className="eai eai--collapsed">
        <button type="button" className="eai-fab" onClick={() => setCollapsed(false)} aria-label="Open AI composer">
          <Sparkles size={19} />
        </button>
      </div>
    )
  }

  return (
    <div className="eai">
      {error && <p className="eai-error">{error}</p>}
      <div className="eai-box">
        {selection && (
          <button type="button" className="eai-selection" onClick={() => setAttached(selection.slice(0, 4000))} title="Attach selection as AI context without adding it to the prompt">
            <TextCursorInput size={13} /> Use selection
          </button>
        )}
        {attached && (
          <button type="button" className="eai-selection eai-selection--on" onClick={() => setAttached('')} title="Clear attached selection">
            Selection attached ×
          </button>
        )}
        <div className="eai-input">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void submit()
              }
            }}
            placeholder={providers.length ? 'Ask AI to edit this page…' : 'Loading AI providers…'}
            rows={2}
          />
          <button type="button" className="eai-send" onClick={() => void submit()} disabled={!canSend} aria-label="Send to AI">
            <SendHorizonal size={17} />
          </button>
        </div>
      </div>
      {streamText !== null && (
        <div className="eai-stream-pop" role="status" aria-live="polite">
          <div className="eai-stream-pop__head"><Sparkles size={14} /> AI response</div>
          <pre>{streamText ? streamText.slice(-4000) : 'AI is responding…'}</pre>
        </div>
      )}
    </div>
  )
}
