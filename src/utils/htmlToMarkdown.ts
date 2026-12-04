import { sanitizeHtml } from './sanitize'

// Convert note HTML to real Markdown (notes store HTML; exports should be .md).
export function htmlToMarkdown(html: string): string {
  if (typeof document === 'undefined') return html
  const doc = new DOMParser().parseFromString(`<div>${sanitizeHtml(html)}</div>`, 'text/html')
  const root = doc.body.firstElementChild
  if (!root) return ''

  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? ''
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const inner = Array.from(el.childNodes).map(inline).join('')
    switch (el.tagName) {
      case 'STRONG': case 'B': return `**${inner}**`
      case 'EM': case 'I': return `*${inner}*`
      case 'S': case 'STRIKE': case 'DEL': return `~~${inner}~~`
      case 'CODE': return `\`${inner}\``
      case 'MARK': return `==${inner}==`
      case 'A': {
        const href = el.getAttribute('href') ?? ''
        return href ? `[${inner}](${href})` : inner
      }
      case 'BR': return '\n'
      case 'IMG': return `![${el.getAttribute('alt') ?? ''}](${el.getAttribute('src') ?? ''})`
      default: return inner
    }
  }

  const block = (el: Element, depth = 0): string => {
    const tag = el.tagName
    const kids = Array.from(el.childNodes).map((n) => (n.nodeType === Node.ELEMENT_NODE ? block(n as Element, depth) : inline(n))).join('')
    switch (tag) {
      case 'H1': return `# ${kids.trim()}\n\n`
      case 'H2': return `## ${kids.trim()}\n\n`
      case 'H3': return `### ${kids.trim()}\n\n`
      case 'H4': case 'H5': case 'H6': return `#### ${kids.trim()}\n\n`
      case 'P': return `${kids.trim()}\n\n`
      case 'BLOCKQUOTE': return kids.split('\n').map((l) => (l.trim() ? `> ${l}` : '>')).join('\n') + '\n\n'
      case 'PRE': {
        const code = el.querySelector('code')
        const lang = code?.className.match(/language-([\w+-]+)/)?.[1] ?? ''
        return '```' + lang + '\n' + (code?.textContent ?? el.textContent ?? '') + '\n```\n\n'
      }
      case 'UL': case 'OL': {
        const items = Array.from(el.children).filter((c) => c.tagName === 'LI')
        return items.map((li, i) => {
          const task = li.querySelector(':scope > input[type="checkbox"]')
          const text = Array.from(li.childNodes)
            .filter((n) => n !== task)
            .map((n) => (n.nodeType === Node.ELEMENT_NODE ? inline(n) : inline(n)))
            .join('')
            .trim()
          const marker = task ? `- [${(task as HTMLInputElement).checked ? 'x' : ' '}] ` : tag === 'OL' ? `${i + 1}. ` : '- '
          return marker + text
        }).join('\n') + '\n\n'
      }
      case 'HR': return '---\n\n'
      case 'TABLE': {
        const rows = Array.from(el.querySelectorAll('tr')).map((tr) =>
          `| ${Array.from(tr.querySelectorAll('th,td')).map((c) => inline(c).trim()).join(' | ')} |`,
        )
        return rows.join('\n') + '\n\n'
      }
      case 'DIV': case 'SECTION': case 'ARTICLE': return kids
      default: return kids
    }
  }

  let out = ''
  for (const child of Array.from(root.childNodes)) {
    out += child.nodeType === Node.ELEMENT_NODE ? block(child as Element) : inline(child)
  }
  return out.replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
