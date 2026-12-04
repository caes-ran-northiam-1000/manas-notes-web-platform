import { sanitizeHtml } from './sanitize'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inline(text: string): string {
  const codes: string[] = []
  let out = text.replace(/`([^`]+)`/g, (_m, code: string) => {
    codes.push(`<code>${escapeHtml(code)}</code>`)
    return `\u0000${codes.length - 1}\u0000`
  })

  out = escapeHtml(out)

  // `out` is already HTML-escaped at this point — insert entities directly.
  out = out.replace(/\[\[([^\]|]{1,120})(?:\|([^\]]{1,120}))?\]\]/g, (_m, target: string, label?: string) => {
    const t = target.trim()
    const l = (label ?? target).trim()
    return `<span class="wiki-link" data-wiki="${t}">${l}</span>`
  })
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '<img alt="$1" src="$2" loading="lazy">')
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>')
  out = out.replace(/==([^=]+)==/g, '<mark>$1</mark>')
  out = out.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
  out = out.replace(/(^|[^_\w])_([^_\n]+)_(?!_)/g, '$1<em>$2</em>')

  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)] ?? '')
  return out
}

function tableCells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
}

function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim())
}

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let list: 'ul' | 'ol' | 'task' | null = null
  let para: string[] = []
  let quote: string[] = []
  let code: string[] | null = null
  let codeLang = ''

  const flushPara = () => {
    if (!para.length) return
    out.push(`<p>${para.map(inline).join('<br>')}</p>`)
    para = []
  }
  const flushList = () => {
    if (list) {
      out.push(`</${list === 'task' ? 'ul' : list}>`)
      list = null
    }
  }
  const flushQuote = () => {
    if (!quote.length) return
    out.push(`<blockquote><p>${quote.map(inline).join('<br>')}</p></blockquote>`)
    quote = []
  }
  const flushAll = () => {
    flushPara()
    flushList()
    flushQuote()
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? ''
    const line = raw.trimEnd()
    const trimmed = line.trim()

    if (code !== null) {
      if (trimmed.startsWith('```')) {
        const cls = codeLang ? ` class="language-${escapeHtml(codeLang)}"` : ''
        out.push(`<pre><code${cls}>${escapeHtml(code.join('\n'))}</code></pre>`)
        code = null
        codeLang = ''
      } else {
        code.push(raw)
      }
      continue
    }

    if (!trimmed) {
      flushAll()
      continue
    }

    if (trimmed.startsWith('```')) {
      flushAll()
      code = []
      codeLang = trimmed.slice(3).trim()
      continue
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      flushAll()
      const level = heading[1]!.length
      out.push(`<h${level}>${inline(heading[2]!)}</h${level}>`)
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushAll()
      out.push('<hr>')
      continue
    }

    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? '')) {
      flushAll()
      const headers = tableCells(trimmed)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && (lines[i] ?? '').trim().includes('|') && (lines[i] ?? '').trim()) {
        rows.push(tableCells(lines[i] ?? ''))
        i++
      }
      i--
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${headers.map((_, idx) => `<td>${inline(r[idx] ?? '')}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      )
      continue
    }

    const quoteLine = trimmed.match(/^>\s?(.*)$/)
    if (quoteLine) {
      flushPara()
      flushList()
      quote.push(quoteLine[1]!)
      continue
    }
    flushQuote()

    const task = trimmed.match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/)
    if (task) {
      flushPara()
      if (list !== 'task') {
        flushList()
        out.push('<ul class="task-list">')
        list = 'task'
      }
      const checked = task[1]!.toLowerCase() === 'x' ? ' checked' : ''
      out.push(`<li class="task-item"><input type="checkbox" disabled${checked}> ${inline(task[2]!)}</li>`)
      continue
    }

    const bullet = trimmed.match(/^[-*+]\s+(.*)$/)
    if (bullet) {
      flushPara()
      flushQuote()
      if (list !== 'ul') {
        flushList()
        out.push('<ul>')
        list = 'ul'
      }
      out.push(`<li>${inline(bullet[1]!)}</li>`)
      continue
    }

    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/)
    if (numbered) {
      flushPara()
      flushQuote()
      if (list !== 'ol') {
        flushList()
        out.push('<ol>')
        list = 'ol'
      }
      out.push(`<li>${inline(numbered[1]!)}</li>`)
      continue
    }

    flushList()
    para.push(trimmed)
  }

  if (code !== null) {
    const cls = codeLang ? ` class="language-${escapeHtml(codeLang)}"` : ''
    out.push(`<pre><code${cls}>${escapeHtml(code.join('\n'))}</code></pre>`)
  }
  flushAll()
  return sanitizeHtml(out.join('\n'))
}

const AI_META_LINE = /\b(Topic:|Current Content:|Goal:|Constraints:|I should|Check:|Use Markdown|Keep the tone)/i

export function cleanAIResponse(text: string): string {
  const raw = text.replace(/\r\n/g, '\n').trim()
  if (!raw) return ''
  const fenced = raw.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n?```$/i)
  const body = (fenced?.[1] ?? raw).trim()
  if (!AI_META_LINE.test(body)) return body

  const lines = body.split('\n')
  const firstMeta = lines.findIndex((line) => AI_META_LINE.test(line))
  if (firstMeta === -1) return body

  const afterMeta = lines.slice(firstMeta).join('\n')
  const heading = afterMeta.match(/#{1,6}\s+\S/)
  if (heading && heading.index !== undefined) return afterMeta.slice(heading.index).trim()

  for (let i = firstMeta + 1; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim()
    if (!line || AI_META_LINE.test(line) || /^[-*+]\s|^\d+[.)]\s/.test(line)) continue
    return lines.slice(i).join('\n').trim()
  }

  return ''
}

const BLOCK_MARKDOWN = /^(#{1,6}\s|>\s?|[-*+]\s|\d+[.)]\s|```|\|.*\||(-{3,}|\*{3,}|_{3,})$)/
const INLINE_MARKDOWN = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|==[^=]+==|`[^`]+`|\[[^\]]+\]\([^)\s]+[^)]*\)|(^|[^*\w])\*[^*\n]+\*(?!\*)|(^|[^_\w])_[^_\n]+_(?!_))/

function markdownSource(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? ''
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as Element
  if (el.tagName.toLowerCase() === 'br') return '\n'
  return Array.from(el.childNodes).map(markdownSource).join('')
}

function isPlainMarkdownParagraph(el: Element): boolean {
  if (el.tagName !== 'P') return false
  return Array.from(el.children).every((child) => child.tagName === 'BR')
}

function paragraphMarkdown(el: Element): string {
  return markdownSource(el).replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').trim()
}

function looksLikeMarkdown(text: string): boolean {
  if (!text) return false
  return text.split('\n').some((line) => BLOCK_MARKDOWN.test(line.trim())) || INLINE_MARKDOWN.test(text)
}

function markdownListKind(text: string): 'ul' | 'ol' | 'task' | null {
  const first = text.split('\n').map((line) => line.trim()).find(Boolean) ?? ''
  if (/^[-*+]\s+\[[ xX]\]\s+/.test(first)) return 'task'
  if (/^[-*+]\s+/.test(first)) return 'ul'
  if (/^\d+[.)]\s+/.test(first)) return 'ol'
  return null
}

function replaceWithHtml(el: Element, html: string, doc: Document) {
  const tmp = doc.createElement('div')
  tmp.innerHTML = html
  const parent = el.parentNode
  if (!parent) return
  while (tmp.firstChild) parent.insertBefore(tmp.firstChild, el)
  parent.removeChild(el)
}

export function normalizeEditorHtml(html: string): string {
  if (!html || typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = doc.body.firstElementChild
  if (!root) return html

  const items = Array.from(root.children)
  const consumed = new Set<number>()

  for (let i = 0; i < items.length; i++) {
    if (consumed.has(i)) continue
    const el = items[i]!
    if (!isPlainMarkdownParagraph(el)) continue
    const source = paragraphMarkdown(el)
    if (!looksLikeMarkdown(source)) continue

    const kind = markdownListKind(source)
    if (!kind) {
      replaceWithHtml(el, markdownToHtml(source), doc)
      continue
    }

    const parts = [source]
    let j = i + 1
    while (j < items.length && !consumed.has(j)) {
      const next = items[j]!
      if (!isPlainMarkdownParagraph(next)) break
      const nextSource = paragraphMarkdown(next)
      if (!nextSource || markdownListKind(nextSource) !== kind) break
      parts.push(nextSource)
      consumed.add(j)
      next.remove()
      j++
    }
    replaceWithHtml(el, markdownToHtml(parts.join('\n')), doc)
  }

  return sanitizeHtml(root.innerHTML)
}
