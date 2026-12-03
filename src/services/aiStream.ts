export type AIStreamEvent =
  | { type: 'start'; id: string; user: string; provider: string; model: string }
  | { type: 'delta'; id: string; delta: string }
  | { type: 'end'; id: string; text: string; provider: string; model: string }
  | { type: 'error'; id: string; error: string }

const listeners = new Set<(event: AIStreamEvent) => void>()

export function emitAIStream(event: AIStreamEvent) {
  listeners.forEach((listener) => {
    try {
      listener(event)
    } catch {
      /* ignore */
    }
  })
}

export function onAIStream(listener: (event: AIStreamEvent) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
