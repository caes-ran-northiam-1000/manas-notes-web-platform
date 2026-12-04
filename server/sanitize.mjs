import sanitizeHtmlLib from 'sanitize-html'

// Server-side allowlist for note/document HTML. Mirrors the client-side
// DOMPurify config in src/utils/sanitize.ts — keep the two in sync.
const ALLOWED_TAGS = [
  'a', 'abbr', 'b', 'blockquote', 'br', 'button', 'code', 'dd', 'del', 'details',
  'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre',
  'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub',
  'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u',
  'ul', 'var', 'wbr',
]

const ALLOWED_ATTRIBUTES = {
  '*': ['class', 'data-*', 'title', 'dir', 'lang', 'contenteditable'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height', 'loading'],
  input: ['type', 'checked', 'disabled'],
  code: ['class', 'style'],
  pre: ['class', 'style'],
  span: ['class', 'style', 'data-*'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
  ol: ['start', 'reversed', 'type'],
  li: ['value'],
  button: ['type', 'class', 'title', 'data-*'],
}

// Only typography/color CSS — enough for syntax highlighting (shiki) while
// blocking layout/overlay tricks.
const ALLOWED_STYLES = [
  'color', 'background-color', 'background', 'font-family', 'font-size',
  'font-style', 'font-weight', 'font-variant', 'text-decoration',
  'text-decoration-line', 'text-decoration-color', 'text-decoration-style',
  'text-transform', 'letter-spacing', 'line-height', 'opacity',
  'vertical-align', 'white-space',
]

export function sanitizeNoteHtml(html) {
  if (typeof html !== 'string' || !html) return html || ''
  return sanitizeHtmlLib(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedStyles: ALLOWED_STYLES,
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https', 'data'] },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
  })
}
