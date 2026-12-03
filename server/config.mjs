import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const envPath = path.join(projectRoot, '.env')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    let value = trimmed.slice(idx + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!(key in process.env)) process.env[key] = value
  }
}

const csv = (value, fallback) =>
  (value || fallback)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

export const AI_CONFIG = {
  openai: {
    id: 'openai',
    label: 'GPT',
    apiKey: process.env.OPENAI_API_KEY || process.env.AI_OPENAI_API_KEY || '',
    models: csv(process.env.OPENAI_MODELS, 'gpt-4o-mini,gpt-4o'),
  },
  anthropic: {
    id: 'anthropic',
    label: 'Claude',
    apiKey: process.env.ANTHROPIC_API_KEY || process.env.AI_ANTHROPIC_API_KEY || '',
    models: csv(process.env.ANTHROPIC_MODELS, 'claude-3-5-haiku-latest,claude-3-5-sonnet-latest'),
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini',
    apiKey: process.env.GEMINI_API_KEY || process.env.AI_GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
    models: csv(process.env.GEMINI_MODELS, 'gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite'),
  },
  ollama: {
    id: 'ollama',
    label: 'Local',
    baseUrl: (process.env.OLLAMA_HOST || process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/$/, ''),
    models: csv(process.env.OLLAMA_MODELS, 'llama3.1,qwen2.5'),
  },
}

export function getProvider(id) {
  return AI_CONFIG[id] || null
}
