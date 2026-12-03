export interface AIProviderHealth {
  ok: boolean
  latencyMs: number
  checkedAt: string
  detail?: string
}

export interface AIProvider {
  id: 'openai' | 'anthropic' | 'gemini' | 'ollama' | string
  label: string
  available: boolean
  models: string[]
  error?: string
  latencyMs?: number
  checkedAt?: string
  health?: AIProviderHealth
}

export interface AIContext {
  title: string
  content: string
}

export interface AIHistoryMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AIChatResponse {
  success: boolean
  response?: string
  provider?: string
  model?: string
  error?: string
}

export type AIActionName = 'summarize' | 'extract_tasks' | 'tags' | 'outline' | 'rewrite' | 'verify' | 'critique'
export type EditScope = 'flag' | 'light' | 'moderate' | 'heavy'

export interface AIActionResponse {
  success: boolean
  action?: AIActionName
  data?: unknown
  provider?: string
  model?: string
  error?: string
}

export interface AIPreset {
  id: string
  name: string
  provider: string
  model: string
  temperature?: number
}

const PRESETS_KEY = 'meister-ai-presets:v1'
const FALLBACK_KEY = 'meister-ai-fallback:v1'

const NON_TEXT_MODEL = /tts|image|audio|transcribe|lyria|robotics|computer-use|deep-research|antigravity|omni/i

function textCapableModels(providerId: string, models: string[]): string[] {
  if (providerId !== 'gemini') return models
  const filtered = models.filter((m) => !NON_TEXT_MODEL.test(m))
  return filtered.length ? filtered : models.slice(0, 8)
}

export async function fetchAIProviders(): Promise<AIProvider[]> {
  const res = await fetch('/api/ai/providers')
  const data = await res.json()
  if (!res.ok || !data?.success) throw new Error(data?.error || `AI providers → ${res.status}`)
  return (data.providers as AIProvider[]).map((p) => ({ ...p, models: textCapableModels(p.id, p.models ?? []) }))
}

export async function sendAIChat(payload: {
  provider: string
  model: string
  message: string
  context?: AIContext
  history?: AIHistoryMessage[]
}): Promise<AIChatResponse> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json()) as AIChatResponse
  if (!res.ok || !data?.success) {
    return { success: false, error: data?.error || `AI chat → ${res.status}` }
  }
  return data
}

export async function sendAIAction(payload: {
  provider: string
  model: string
  action: AIActionName
  instruction?: string
  context?: AIContext
}): Promise<AIActionResponse> {
  const res = await fetch('/api/ai/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = (await res.json()) as AIActionResponse
  if (!res.ok || !data?.success) {
    return { success: false, error: data?.error || `AI action → ${res.status}` }
  }
  return data
}

export async function streamAIChat(
  payload: Parameters<typeof sendAIChat>[0],
  onDelta: (text: string) => void,
): Promise<AIChatResponse> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 120000)
  try {
    const res = await fetch('/api/ai/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}))
      return { success: false, error: data?.error || `AI stream → ${res.status}` }
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let done: AIChatResponse | null = null
    let streamError: string | null = null
    while (true) {
      const { value, done: finished } = await reader.read()
      if (finished) break
      buffer += decoder.decode(value, { stream: true })
      const events = buffer.split('\n\n')
      buffer = events.pop() ?? ''
      for (const block of events) {
        const event = block.match(/^event: (.+)$/m)?.[1]
        const dataLine = block.match(/^data: (.+)$/m)?.[1]
        if (!event || !dataLine) continue
        try {
          const data = JSON.parse(dataLine)
          if (event === 'delta' && typeof data.text === 'string') onDelta(data.text)
          if (event === 'done') done = data as AIChatResponse
          if (event === 'error') streamError = data?.error || 'AI stream failed.'
        } catch {
          /* ignore malformed SSE */
        }
      }
    }
    if (streamError) return { success: false, error: streamError }
    if (!done?.success) return { success: false, error: done?.error || 'AI stream ended without a response.' }
    return done
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return { success: false, error: 'AI stream timed out.' }
    throw err
  } finally {
    clearTimeout(timeout)
  }
}

const STYLE_KEY = 'meister-ai-style:v1'
const SCOPE_KEY = 'meister-ai-scope:v1'

export const DEFAULT_AI_STYLE = `You are a writing and editing partner on this document.
Before helping, read the brief and style guidance when present.
Rules:
1. Edit the selected text or the requested target only. Leave everything else unchanged.
2. Use the stated scope: flag only, light touch, moderate or heavy. If none is stated, use light touch.
3. Keep the author's voice and meaning. Do not add facts, numbers, quotes or sources that are not in the materials. Mark anything uncertain with [CHECK].
4. After an edit, give a short list of what changed and why.
5. If a request is unclear, ask one question before editing.
6. Comment conventions: Q: is a question, FIX: is a required change, CHECK: is a fact to verify.`

export function loadAIStyle(): string {
  try {
    const raw = localStorage.getItem(STYLE_KEY)
    return raw ? String(JSON.parse(raw)) : DEFAULT_AI_STYLE
  } catch {
    return DEFAULT_AI_STYLE
  }
}

export function saveAIStyle(value: string) {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify(value))
  } catch {
    /* ignore */
  }
}

export function loadEditScope(): EditScope {
  try {
    const raw = localStorage.getItem(SCOPE_KEY)
    return raw === 'flag' || raw === 'moderate' || raw === 'heavy' ? raw : 'light'
  } catch {
    return 'light'
  }
}

export function saveEditScope(value: EditScope) {
  try {
    localStorage.setItem(SCOPE_KEY, value)
  } catch {
    /* ignore */
  }
}

export function editScopeInstruction(scope: EditScope): string {
  switch (scope) {
    case 'flag':
      return 'Flag problems only. Do not change the text.'
    case 'moderate':
      return 'Rewrite sentences for clarity and flow. Keep structure and meaning.'
    case 'heavy':
      return 'Restructure and rewrite as needed, keeping only the core ideas.'
    default:
      return 'Fix errors and awkward phrasing. Preserve wording where possible.'
  }
}

export function loadPresets(): AIPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function savePresets(presets: AIPreset[]) {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets.slice(0, 30)))
  } catch {
    /* ignore */
  }
}

export function loadFallbackEnabled(): boolean {
  try {
    return localStorage.getItem(FALLBACK_KEY) !== 'off'
  } catch {
    return true
  }
}

export function saveFallbackEnabled(enabled: boolean) {
  try {
    localStorage.setItem(FALLBACK_KEY, enabled ? 'on' : 'off')
  } catch {
    /* ignore */
  }
}

const ENGINE_KEY = 'meister-ai-engine:v1'

export function loadAIEngine(): { provider?: string; model?: string } {
  try {
    const raw = localStorage.getItem(ENGINE_KEY)
    return raw ? (JSON.parse(raw) as { provider?: string; model?: string }) : {}
  } catch {
    return {}
  }
}

export function saveAIEngine(provider: string, model: string) {
  try {
    localStorage.setItem(ENGINE_KEY, JSON.stringify({ provider, model }))
    window.dispatchEvent(new Event('ai-engine'))
  } catch {
    /* ignore */
  }
}

export function onAIEngineChange(cb: () => void) {
  window.addEventListener('ai-engine', cb)
  return () => window.removeEventListener('ai-engine', cb)
}
