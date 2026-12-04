import { describe, it, expect } from 'vitest'
import { sanitizeHtml } from './sanitize'

describe('sanitizeHtml', () => {
  it('strips script tags and event handlers', () => {
    const out = sanitizeHtml('<p onclick="x()">hi</p><script>alert(1)</script>')
    expect(out).not.toContain('script')
    expect(out).not.toContain('onclick')
    expect(out).toContain('hi')
  })

  it('strips javascript: URLs', () => {
    const out = sanitizeHtml('<a href="javascript:alert(1)">x</a>')
    expect(out).not.toContain('javascript:')
  })

  it('keeps safe formatting and data attributes', () => {
    const out = sanitizeHtml('<h2 class="x">T</h2><ul><li>- [ ] t</li></ul><span class="wiki-link" data-wiki="N">N</span>')
    expect(out).toContain('<h2')
    expect(out).toContain('wiki-link')
    expect(out).toContain('data-wiki')
  })

  it('keeps checkbox inputs used by task lists', () => {
    const out = sanitizeHtml('<li class="task-item"><input type="checkbox" disabled checked> x</li>')
    expect(out).toContain('type="checkbox"')
  })
})
