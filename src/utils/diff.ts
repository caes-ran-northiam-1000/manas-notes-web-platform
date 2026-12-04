import { diffLines } from 'diff'
import { sanitizeHtml } from './sanitize'

export function htmlToText(html: string): string {
  if (typeof document === 'undefined') return html.replace(/<[^>]+>/g, ' ')
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

export interface DiffRow {
  type: 'same' | 'add' | 'del'
  text: string
}

/** Line diff between two HTML fragments, rendered as text rows. */
export function htmlDiff(beforeHtml: string, afterHtml: string): DiffRow[] {
  const before = htmlToText(beforeHtml)
  const after = htmlToText(afterHtml)
  return diffLines(before, after).map((part) => ({
    type: part.added ? 'add' : part.removed ? 'del' : 'same',
    text: part.value.replace(/\n$/, ''),
  }))
}

export { sanitizeHtml }
