import { getProvider } from '../config.mjs'

const SYSTEM_PROMPT = `You are a concise writing assistant inside a local-first notes app.
Help the user ask questions, summarize notes, rewrite text, and generate new note content.
When note context is provided, treat it as the primary source material.
Return clean Markdown. Do not claim to have performed actions outside the text response.`

function contextBlock(context) {
  if (!context?.content) return ''
  return `\n\nCurrent note context:\nTitle: ${context.title || 'Untitled'}\nContent:\n${context.content}`
}

function messagesFor({ message, context, history = [] }) {
  const system = `${SYSTEM_PROMPT}${contextBlock(context)}`
  const prior = history
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content }))
  return { system, prior, user: message }
}

async function fetchJson(url, options, timeoutMs = 60000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...options, signal: controller.signal })
    const text = await res.text()
    let data
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { raw: text }
    }
    if (!res.ok) {
      const message = data?.error?.message || data?.error || data?.message || `HTTP ${res.status}`
      throw new Error(typeof message === 'string' ? message : JSON.stringify(message))
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}

async function openAIChat({ model, message, context, history }) {
  const cfg = getProvider('openai')
  if (!cfg.apiKey) throw new Error('OpenAI API key is not configured on the backend.')
  const { system, prior, user } = messagesFor({ message, context, history })
  const data = await fetchJson('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        ...prior,
        { role: 'user', content: user },
      ],
      temperature: 0.4,
    }),
  })
  const response = data?.choices?.[0]?.message?.content
  if (typeof response !== 'string' || !response.trim()) throw new Error('OpenAI returned an empty response.')
  return response.trim()
}

async function anthropicChat({ model, message, context, history }) {
  const cfg = getProvider('anthropic')
  if (!cfg.apiKey) throw new Error('Anthropic API key is not configured on the backend.')
  const { system, prior, user } = messagesFor({ message, context, history })
  const data = await fetchJson('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      system,
      messages: [...prior, { role: 'user', content: user }],
    }),
  })
  const response = Array.isArray(data?.content)
    ? data.content.map((part) => (part?.type === 'text' ? part.text : '')).join('')
    : ''
  if (!response.trim()) throw new Error('Claude returned an empty response.')
  return response.trim()
}

async function ollamaChat({ model, message, context, history }) {
  const cfg = getProvider('ollama')
  const { system, prior, user } = messagesFor({ message, context, history })
  const data = await fetchJson(`${cfg.baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: 'system', content: system },
        ...prior,
        { role: 'user', content: user },
      ],
    }),
  }, 120000)
  const response = data?.message?.content
  if (typeof response !== 'string' || !response.trim()) throw new Error('Ollama returned an empty response.')
  return response.trim()
}

async function geminiChat({ model, message, context, history }) {
  const cfg = getProvider('gemini')
  if (!cfg.apiKey) throw new Error('Gemini API key is not configured on the backend.')
  const modelId = model.replace(/^models\//, '')
  const { system, prior, user } = messagesFor({ message, context, history })
  const contents = [
    ...prior.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: user }] },
  ]
  const data = await fetchJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cfg.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.4 },
    }),
  })
  const response = Array.isArray(data?.candidates?.[0]?.content?.parts)
    ? data.candidates[0].content.parts.map((part) => part?.text || '').join('')
    : ''
  if (!response.trim()) throw new Error('Gemini returned an empty response.')
  return response.trim()
}

const PROVIDERS = {
  openai: openAIChat,
  anthropic: anthropicChat,
  gemini: geminiChat,
  ollama: ollamaChat,
}

export async function chatWithProvider({ provider, model, message, context, history }) {
  const fn = PROVIDERS[provider]
  if (!fn) throw new Error(`Unsupported AI provider: ${provider}`)
  if (!model) throw new Error('A model must be selected.')
  return fn({ model, message, context, history })
}

export async function listOllamaModels() {
  const cfg = getProvider('ollama')
  const data = await fetchJson(`${cfg.baseUrl}/api/tags`, { method: 'GET' }, 2500)
  const models = Array.isArray(data?.models) ? data.models.map((m) => m?.name).filter(Boolean) : []
  return models.length ? models : cfg.models
}

export async function listGeminiModels() {
  const cfg = getProvider('gemini')
  if (!cfg.apiKey) throw new Error('Gemini API key is not configured on the backend.')
  const data = await fetchJson('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    method: 'GET',
    headers: { 'x-goog-api-key': cfg.apiKey },
  }, 10000)
  const models = (Array.isArray(data?.models) ? data.models : [])
    .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m?.name || '').replace(/^models\//, ''))
    .filter(Boolean)
  return models.length ? models : cfg.models
}

export async function listOpenAIModels() {
  const cfg = getProvider('openai')
  if (!cfg.apiKey) throw new Error('OpenAI API key is not configured on the backend.')
  const data = await fetchJson('https://api.openai.com/v1/models', {
    method: 'GET',
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
  }, 10000)
  const models = (Array.isArray(data?.data) ? data.data : [])
    .map((m) => m?.id)
    .filter((id) => typeof id === 'string' && /^(gpt|o\d|chatgpt|codex|computer-use)/.test(id) && !/embed|tts|whisper|dalle|moderation|sora|realtime|transcribe|audio|image|video/.test(id))
  return models.length ? models.sort() : cfg.models
}

export async function listAnthropicModels() {
  const cfg = getProvider('anthropic')
  if (!cfg.apiKey) throw new Error('Anthropic API key is not configured on the backend.')
  const data = await fetchJson('https://api.anthropic.com/v1/models?limit=1000', {
    method: 'GET',
    headers: {
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
  }, 10000)
  const models = (Array.isArray(data?.data) ? data.data : [])
    .map((m) => m?.id)
    .filter((id) => typeof id === 'string' && id.includes('claude'))
  return models.length ? models.sort() : cfg.models
}
