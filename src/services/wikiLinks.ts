import type { Note } from '../data/notes'

// [[wiki link]] support: extract targets from note HTML, resolve them to
// notes by id or title, and compute backlinks across the workspace.

const WIKI_RE = /\[\[([^\]|]{1,120})(?:\|([^\]]{1,120}))?\]\]/g

function htmlToText(html: string): string {
  if (typeof document === 'undefined') return html.replace(/<[^>]+>/g, ' ')
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  return doc.body.textContent ?? ''
}

/** All [[targets]] referenced by a note's content (display text or target). */
export function extractWikiTargets(html: string): string[] {
  const text = htmlToText(html)
  const out = new Set<string>()
  for (const m of text.matchAll(WIKI_RE)) {
    const target = (m[2] ?? m[1] ?? '').trim()
    if (target) out.add(target)
  }
  return [...out]
}

export function resolveWikiTarget(notes: Note[], target: string): Note | undefined {
  const t = target.trim().toLowerCase()
  return (
    notes.find((n) => n.id === target) ??
    notes.find((n) => (n.title || 'Untitled').toLowerCase() === t) ??
    notes.find((n) => (n.title || 'Untitled').toLowerCase().includes(t))
  )
}

/** Notes that link TO the given note (by id or title). */
export function backlinksFor(notes: Note[], note: Note): Note[] {
  const selfTitles = new Set([note.id.toLowerCase(), (note.title || 'Untitled').toLowerCase()])
  return notes.filter((n) => {
    if (n.id === note.id) return false
    return extractWikiTargets(n.contentHtml).some((t) => selfTitles.has(t.toLowerCase()))
  })
}

/** Outgoing [[links]] of a note resolved to actual notes. */
export function outgoingLinks(notes: Note[], note: Note): { target: string; note?: Note }[] {
  return extractWikiTargets(note.contentHtml).map((target) => ({
    target,
    note: resolveWikiTarget(notes.filter((n) => n.id !== note.id), target),
  }))
}

/**
 * Wrap [[target]] / [[target|label]] occurrences in text nodes with
 * <span class="wiki-link" data-wiki="target">. Skips pre/code/a/.wiki-link.
 * Mutates the DOM in place; the spans persist in contentHtml on save.
 */
export function linkifyWikiDom(root: HTMLElement) {
  if (typeof document === 'undefined') return
  const doc = document
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (parent.closest('pre,code,a,.wiki-link,script,style')) return NodeFilter.FILTER_REJECT
      return /\[\[[^\]]{1,120}\]\]/.test(node.nodeValue ?? '')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT
    },
  })
  const targets: Text[] = []
  while (walker.nextNode()) targets.push(walker.currentNode as Text)
  for (const textNode of targets) {
    const raw = textNode.nodeValue ?? ''
    if (!raw.includes('[[')) continue
    const frag = doc.createDocumentFragment()
    let last = 0
    WIKI_RE.lastIndex = 0
    let m: RegExpExecArray | null
    let changed = false
    while ((m = WIKI_RE.exec(raw))) {
      const target = (m[2] ?? m[1] ?? '').trim()
      const label = (m[2] ? m[1] : m[1])?.trim() ?? ''
      if (!target) continue
      if (m.index > last) frag.appendChild(doc.createTextNode(raw.slice(last, m.index)))
      const span = doc.createElement('span')
      span.className = 'wiki-link'
      span.dataset.wiki = target
      span.textContent = label || target
      frag.appendChild(span)
      last = m.index + m[0].length
      changed = true
    }
    if (!changed) continue
    if (last < raw.length) frag.appendChild(doc.createTextNode(raw.slice(last)))
    textNode.parentNode?.replaceChild(frag, textNode)
  }
}
