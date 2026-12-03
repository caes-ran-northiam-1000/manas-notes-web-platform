import { codeToHtml } from 'shiki'

export async function highlightCodeBlocks(root: HTMLElement | null) {
  if (!root) return
  const codes = Array.from(root.querySelectorAll<HTMLElement>('pre code'))
  for (const code of codes) {
    if (code.dataset.shiki) continue
    const text = code.textContent ?? ''
    if (!text.trim()) continue
    const lang = (code.className.match(/language-([\w+-]+)/)?.[1] || 'text').toLowerCase()
    try {
      const html = await codeToHtml(text, { lang, theme: 'github-dark-default' })
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const inner = doc.querySelector('pre code')?.innerHTML
      if (inner != null) {
        code.innerHTML = inner
        code.dataset.shiki = '1'
      }
    } catch {
      /* unsupported language */
    }
  }
}
