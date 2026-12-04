// execCommand-free editing commands for the contenteditable note body.
// Works on the current Selection inside the editor root element.

const INLINE_TAGS: Record<string, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strikeThrough: 's',
}

function selectionRange(root: HTMLElement): Range | null {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return null
  const range = sel.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return null
  return range
}

function closestWithin(node: Node | null, root: HTMLElement, selector: string): Element | null {
  let el: Element | null = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement ?? null
  while (el && el !== root) {
    if (el.matches(selector)) return el
    el = el.parentElement
  }
  return null
}

function unwrap(el: Element) {
  const parent = el.parentNode
  if (!parent) return
  while (el.firstChild) parent.insertBefore(el.firstChild, el)
  parent.removeChild(el)
}

/** Toggle an inline mark over the selection. Collapsed selection inserts an empty mark. */
export function toggleInline(root: HTMLElement, tag: string, className?: string) {
  const range = selectionRange(root)
  if (!range) return
  const sel = window.getSelection()
  if (sel?.isCollapsed) {
    const el = document.createElement(tag)
    if (className) el.className = className
    el.appendChild(document.createElement('br'))
    range.insertNode(el)
    const r = document.createRange()
    r.selectNodeContents(el)
    r.collapse(true)
    sel?.removeAllRanges()
    sel?.addRange(r)
    return
  }
  // If the whole selection is already inside a single matching element, unwrap it.
  const existing = closestWithin(range.commonAncestorContainer, root, tag)
  if (existing && existing !== root && range.intersectsNode(existing)) {
    const elRange = document.createRange()
    elRange.selectNodeContents(existing)
    if (range.compareBoundaryPoints(Range.START_TO_START, elRange) >= 0 &&
        range.compareBoundaryPoints(Range.END_TO_END, elRange) <= 0) {
      unwrap(existing)
      return
    }
  }
  const el = document.createElement(tag)
  if (className) el.className = className
  try {
    range.surroundContents(el)
  } catch {
    el.appendChild(range.extractContents())
    range.insertNode(el)
  }
  const r = document.createRange()
  r.selectNodeContents(el)
  r.collapse(false)
  sel?.removeAllRanges()
  sel?.addRange(r)
}

export function toggleMark(root: HTMLElement) {
  toggleInline(root, 'mark')
}

export function createLink(root: HTMLElement, url: string) {
  if (!url) return
  const safe = /^https?:\/\//i.test(url) || /^mailto:/i.test(url) ? url : `https://${url}`
  const range = selectionRange(root)
  if (!range) return
  const sel = window.getSelection()
  if (sel?.isCollapsed) {
    const a = document.createElement('a')
    a.href = safe
    a.textContent = safe
    range.insertNode(a)
    const r = document.createRange()
    r.selectNodeContents(a)
    r.collapse(false)
    sel.removeAllRanges()
    sel.addRange(r)
    return
  }
  const a = document.createElement('a')
  a.href = safe
  a.target = '_blank'
  a.rel = 'noreferrer'
  try {
    range.surroundContents(a)
  } catch {
    a.appendChild(range.extractContents())
    range.insertNode(a)
  }
}

const BLOCK_SELECTOR = 'p,div,h1,h2,h3,h4,h5,h6,blockquote,pre,li,section'

function selectedBlocks(root: HTMLElement, range: Range): HTMLElement[] {
  const blocks = new Set<HTMLElement>()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
  let node = walker.currentNode as HTMLElement
  // Collect block elements intersecting the range.
  const all = Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR))
  for (const el of all) {
    try {
      if (range.intersectsNode(el)) blocks.add(el)
    } catch {
      /* ignore */
    }
  }
  void node
  return [...blocks]
}

/** Change the block type of every block intersecting the selection. */
export function formatBlock(root: HTMLElement, tag: string) {
  const range = selectionRange(root)
  if (!range) return
  const blocks = selectedBlocks(root, range)
  for (const block of blocks) {
    // Don't re-wrap nested blocks (e.g. li inside ul) — only outermost.
    if (block.parentElement && block.parentElement.closest(BLOCK_SELECTOR) && block.parentElement !== root) continue
    const el = document.createElement(tag)
    el.innerHTML = block.innerHTML
    block.replaceWith(el)
  }
}

function unwrapList(list: HTMLElement) {
  const parent = list.parentNode
  if (!parent) return
  const frag = document.createDocumentFragment()
  for (const li of Array.from(list.children)) {
    const p = document.createElement('p')
    p.innerHTML = li.innerHTML
    frag.appendChild(p)
  }
  parent.insertBefore(frag, list)
  parent.removeChild(list)
}

/** Toggle a bulleted/numbered list over the selected blocks. */
export function toggleList(root: HTMLElement, ordered: boolean) {
  const range = selectionRange(root)
  if (!range) return
  const existing = closestWithin(range.commonAncestorContainer, root, 'ul,ol')
  if (existing && existing !== root) {
    unwrapList(existing as HTMLElement)
    return
  }
  const blocks = selectedBlocks(root, range).filter(
    (el) => !el.closest('ul,ol') || el.tagName === 'LI',
  )
  if (!blocks.length) return
  const list = document.createElement(ordered ? 'ol' : 'ul')
  const first = blocks[0]!
  const parent = first.parentNode
  if (!parent) return
  parent.insertBefore(list, first!)
  for (const block of blocks) {
    const li = document.createElement('li')
    li.innerHTML = block.tagName === 'LI' ? block.innerHTML : block.innerHTML
    if (block.tagName !== 'LI') {
      // Move the block's inline content into the li.
      li.innerHTML = block.innerHTML
      list.appendChild(li)
      block.remove()
    } else {
      list.appendChild(li)
      block.remove()
    }
  }
}

export function insertHorizontalRule(root: HTMLElement) {
  const range = selectionRange(root) ?? (() => {
    const r = document.createRange()
    r.selectNodeContents(root)
    r.collapse(false)
    return r
  })()
  const hr = document.createElement('hr')
  range.deleteContents()
  range.insertNode(hr)
  const r = document.createRange()
  r.setStartAfter(hr)
  r.collapse(true)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(r)
}

/** Remove inline formatting (links, marks) inside the selection. */
export function removeFormat(root: HTMLElement) {
  const range = selectionRange(root)
  if (!range) return
  const frag = range.extractContents()
  const tmp = document.createElement('div')
  tmp.appendChild(frag)
  for (const el of Array.from(tmp.querySelectorAll('a,strong,em,u,s,mark,code,span'))) {
    unwrap(el)
  }
  range.insertNode(tmp)
}

export { INLINE_TAGS }
