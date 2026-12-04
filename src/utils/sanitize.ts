import DOMPurify from 'dompurify'

// Client-side allowlist — mirrors server/sanitize.mjs. Keep in sync.
const ALLOWED_TAGS = [
  'a', 'abbr', 'b', 'blockquote', 'br', 'button', 'code', 'dd', 'del', 'details',
  'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre',
  'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub',
  'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u',
  'ul', 'var', 'wbr',
]

const ALLOWED_ATTR = [
  'class', 'data-*', 'title', 'dir', 'lang', 'contenteditable',
  'href', 'target', 'rel', 'src', 'alt', 'width', 'height', 'loading',
  'type', 'checked', 'disabled', 'colspan', 'rowspan',
  'start', 'reversed', 'value', 'style',
]

const CONFIG = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOW_DATA_ATTR: true,
  // Allow http(s), mailto and data: URIs for images; DOMPurify still strips
  // javascript: and other dangerous schemes by default.
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
}

export function sanitizeHtml(html: string): string {
  if (!html || typeof window === 'undefined') return html
  return DOMPurify.sanitize(html, CONFIG)
}
