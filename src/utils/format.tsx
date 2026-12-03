import type { ReactNode } from 'react'

const RE = /([#@][\w-]+)/g

export function renderInline(text: string): ReactNode[] {
  return text.split(RE).map((part, i) => {
    if (!part) return null
    if (part.startsWith('#'))
      return (
        <span key={i} className="mention mention--tag">
          {part}
        </span>
      )
    if (part.startsWith('@'))
      return (
        <span key={i} className="mention mention--user">
          {part}
        </span>
      )
    return part
  })
}
