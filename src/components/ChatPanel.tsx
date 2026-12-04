import { useEffect, useRef, useState } from 'react'
import { SendHorizonal, Sparkles } from 'lucide-react'
import { fetchAIProviders, sendAIChat } from '../services/ai'
import { cleanAIResponse } from '../utils/markdown'
import { renderInline } from '../utils/format'
import { storeGet, storeSet } from '../services/localStore'

interface ChatMsg {
  id: string
  author: string
  me?: boolean
  text: string
  ts: number
}

export const CHAT_KEY = 'meister-chat:v1'
const uid = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

function loadChat(): ChatMsg[] {
  try {
    const raw = storeGet(CHAT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as ChatMsg[]
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    /* ignore */
  }
  return [
    {
      id: 'welcome',
      author: 'Project',
      text: "This is the start of the Northiam's Team's Project chat — talk about the project right next to its tasks.",
      ts: Date.now() - 1000 * 60 * 60,
    },
    { id: 'hi', author: 'Northiam Ran', me: true, text: 'hi', ts: Date.now() - 1000 * 60 * 16 },
  ]
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

export default function ChatPanel() {
  const [messages, setMessages] = useState<ChatMsg[]>(loadChat)
  const [draft, setDraft] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      storeSet(CHAT_KEY, JSON.stringify(messages))
    } catch {
      /* ignore */
    }
  }, [messages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const draftWithAI = async () => {
    if (aiBusy) return
    setAiBusy(true)
    setAiError('')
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
      const recent = messages.slice(-12).map((m) => `${m.me ? 'You' : m.author}: ${m.text}`).join('\n')
      const current = draft.trim()
      const res = await sendAIChat({
        provider: provider.id,
        model,
        message: [
          'You are drafting a chat reply for Northiam Ran in a team project chat.',
          current ? `Current draft to improve:\n${current}` : 'Draft a helpful reply to the latest team message.',
          `Conversation:\n${recent}`,
          'Return ONLY the final chat message text. No quotes, no explanation, no markdown.',
        ].join('\n\n'),
        history: [],
      })
      if (!res.success) throw new Error(res.error || 'AI request failed.')
      const text = cleanAIResponse(res.response ?? '').trim()
      if (!text) throw new Error('AI returned an empty response.')
      setDraft(text)
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err))
    } finally {
      setAiBusy(false)
    }
  }

  const send = () => {
    const text = draft.trim()
    if (!text) return
    setMessages((ms) => [...ms, { id: uid(), author: 'Northiam Ran', me: true, text, ts: Date.now() }])
    setDraft('')
    // Simulated teammate reply so the chat feels alive.
    setTimeout(() => {
      setMessages((ms) => [
        ...ms,
        {
          id: uid(),
          author: 'Alex Meyer',
          text: 'Got it — I\u2019ll take a look.',
          ts: Date.now(),
        },
      ])
    }, 1200)
  }

  return (
    <div className="chat-panel">
      <div className="chat-scroll">
        <div className="chat-inner">
          {messages.map((m) => (
            <div key={m.id} className={`chat-msg${m.me ? ' chat-msg--me' : ''}`}>
              <span className={`chat-avatar${m.me ? ' chat-avatar--me' : ''}`}>
                {m.author === 'Project' ? '💬' : m.author.split(' ').map((w) => w[0]).join('')}
              </span>
              <div className="chat-msg__body">
                <div className="chat-msg__head">
                  <span className="chat-author">{m.author}</span>
                  <span className="chat-time">{timeFmt.format(new Date(m.ts))}</span>
                </div>
                <p className="chat-text">{renderInline(m.text)}</p>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </div>
      <div className="chat-input-wrap">
        <div className="chat-input-card">
          <textarea
            className="chat-input"
            placeholder="Message the team"
            value={draft}
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
          />
          <button
            type="button"
            className="chat-ai"
            aria-label="Draft with AI"
            title="Draft with AI"
            disabled={aiBusy}
            onClick={() => void draftWithAI()}
          >
            <Sparkles size={18} />
          </button>
          <button
            type="button"
            className="chat-send"
            aria-label="Send"
            disabled={!draft.trim()}
            onClick={send}
          >
            <SendHorizonal size={20} />
          </button>
        </div>
        {aiError && <p className="chat-hint chat-hint--error">{aiError}</p>}
        <p className="chat-hint">Shift + Return to add a new line</p>
      </div>
    </div>
  )
}
