import { AI_CONFIG, getProvider } from '../config.mjs'
import { chatWithProvider, listAnthropicModels, listGeminiModels, listOllamaModels, listOpenAIModels } from './providers.mjs'

function cleanHistory(history) {
  if (!Array.isArray(history)) return []
  return history
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 12000) }))
}

function cleanContext(context) {
  if (!context || typeof context !== 'object') return undefined
  return {
    title: typeof context.title === 'string' ? context.title.slice(0, 300) : '',
    content: typeof context.content === 'string' ? context.content.slice(0, 50000) : '',
  }
}

export async function handleAIChat(body = {}) {
  const provider = typeof body.provider === 'string' ? body.provider : ''
  const model = typeof body.model === 'string' ? body.model.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const cfg = getProvider(provider)

  if (!cfg) return { status: 400, body: { success: false, error: 'Unsupported provider.' } }
  if (!model) return { status: 400, body: { success: false, error: 'Model is required.' } }
  if (!message) return { status: 400, body: { success: false, error: 'Message is required.' } }
  if (provider !== 'ollama' && !cfg.apiKey) {
    return { status: 400, body: { success: false, error: `${cfg.label} API key is not configured on the backend.` } }
  }

  try {
    const response = await chatWithProvider({
      provider,
      model,
      message: message.slice(0, 12000),
      context: cleanContext(body.context),
      history: cleanHistory(body.history),
    })
    return { status: 200, body: { success: true, response, provider, model } }
  } catch (err) {
    return { status: 502, body: { success: false, error: String(err?.message || err), provider, model } }
  }
}

const ACTIONS = {
  summarize: 'Return JSON {"summary":"..."}.',
  extract_tasks: 'Return JSON {"tasks":[{"title":"...","tag":"...","due":"YYYY-MM-DD or empty"}]}.',
  tags: 'Return JSON {"tags":["..."]}.',
  outline: 'Return JSON {"outline":["..."]}.',
  rewrite: 'Return JSON {"text":"..."}.',
  verify: 'Return JSON {"claims":[{"claim":"...","location":"...","needsSource":true}]}. List factual claims, numbers, names, quotes and dates that need verification. Do not rewrite the document.',
  critique: 'Return JSON {"comments":[{"quote":"...","issue":"...","suggestion":"..."}]}. Critique only. Do not rewrite the document.',
}

function extractJson(text) {
  const trimmed = String(text || '').trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : trimmed
  const start = candidate.search(/[{[]/)
  if (start < 0) throw new Error('AI did not return JSON.')
  const jsonText = candidate.slice(start)
  return JSON.parse(jsonText)
}

export async function handleAIAction(body = {}) {
  const provider = typeof body.provider === 'string' ? body.provider : ''
  const model = typeof body.model === 'string' ? body.model.trim() : ''
  const action = typeof body.action === 'string' ? body.action.trim() : ''
  const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : ''
  const cfg = getProvider(provider)
  const spec = ACTIONS[action]
  if (!cfg || !spec) return { status: 400, body: { success: false, error: 'Unsupported provider or action.' } }
  if (!model) return { status: 400, body: { success: false, error: 'Model is required.' } }
  if (provider !== 'ollama' && !cfg.apiKey) {
    return { status: 400, body: { success: false, error: `${cfg.label} API key is not configured on the backend.` } }
  }
  const context = cleanContext(body.context)
  const prompt = [
    spec,
    instruction ? `User instruction: ${instruction.slice(0, 4000)}` : '',
    context?.title ? `Note title: ${context.title}` : '',
    context?.content ? `Note content:\n${context.content.slice(0, 30000)}` : '',
    'Return only valid JSON, no markdown explanation.',
  ].filter(Boolean).join('\n\n')
  try {
    const raw = await chatWithProvider({ provider, model, message: prompt, context: undefined, history: [] })
    const data = extractJson(raw)
    return { status: 200, body: { success: true, action, data, provider, model } }
  } catch (err) {
    return { status: 502, body: { success: false, error: String(err?.message || err), provider, model, action } }
  }
}

export async function handleAIProviders() {
  const providers = []
  for (const cfg of Object.values(AI_CONFIG)) {
    const started = Date.now()
    let models = cfg.models
    let available = true
    let error
    let healthOk = true
    let detail
    const finish = () => {
      const latencyMs = Date.now() - started
      providers.push({
        id: cfg.id,
        label: cfg.label,
        available,
        models,
        error,
        latencyMs,
        checkedAt: new Date().toISOString(),
        health: { ok: healthOk, latencyMs, checkedAt: new Date().toISOString(), detail: detail || error || 'ok' },
      })
    }
    if (cfg.id === 'ollama') {
      try {
        models = await listOllamaModels()
      } catch (err) {
        available = false
        healthOk = false
        error = String(err?.message || err)
        detail = error
        models = cfg.models
      }
    } else {
      available = Boolean(cfg.apiKey)
      if (!available) {
        healthOk = false
        error = 'API key not configured'
        detail = error
      } else {
        const lister = { openai: listOpenAIModels, anthropic: listAnthropicModels, gemini: listGeminiModels }[cfg.id]
        if (lister) {
          try {
            models = await lister()
          } catch (err) {
            healthOk = false
            error = String(err?.message || err)
            detail = error
            models = cfg.models
          }
        }
      }
    }
    finish()
  }
  return { status: 200, body: { success: true, providers } }
}
