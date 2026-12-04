import { beforeEach, describe, expect, it } from 'vitest'
import { storeGet, storeInit, storeSet } from './localStore'

describe('localStore AI key migration', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('renames legacy meister-ai-* keys to manas-ai-*', async () => {
    localStorage.setItem('meister-ai-engine:v1', JSON.stringify({ provider: 'ollama', model: 'llama3.1' }))
    localStorage.setItem('meister-ai-panel:v2', '{"provider":"openai"}')
    localStorage.setItem('meister-chat:v1', 'keep-me')

    await storeInit()

    expect(storeGet('manas-ai-engine:v1')).toBe(JSON.stringify({ provider: 'ollama', model: 'llama3.1' }))
    expect(storeGet('manas-ai-panel:v2')).toBe('{"provider":"openai"}')
    expect(localStorage.getItem('meister-ai-engine:v1')).toBeNull()
    expect(localStorage.getItem('meister-ai-panel:v2')).toBeNull()
    // Non-AI keys untouched
    expect(storeGet('meister-chat:v1')).toBe('keep-me')
  })

  it('does not overwrite an existing manas-ai key', async () => {
    localStorage.setItem('meister-ai-style:v1', 'old-style')
    localStorage.setItem('manas-ai-style:v1', 'new-style')

    await storeInit()

    expect(storeGet('manas-ai-style:v1')).toBe('new-style')
    expect(localStorage.getItem('meister-ai-style:v1')).toBeNull()
  })

  it('round-trips manas-ai keys through storeSet/storeGet', () => {
    storeSet('manas-ai-presets:v1', '[{"id":"p1"}]')
    expect(storeGet('manas-ai-presets:v1')).toBe('[{"id":"p1"}]')
  })
})
