import { describe, it, expect } from 'vitest'
import { markdownToHtml, cleanAIResponse } from './markdown'

describe('markdownToHtml', () => {
  it('converts headings, lists and tasks', () => {
    const html = markdownToHtml('# Title\n\n- [ ] todo\n- [x] done\n\n1. first\n2. second')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('class="task-list"')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('checked')
    expect(html).toContain('<ol>')
  })

  it('escapes HTML in text', () => {
    const html = markdownToHtml('a <script>alert(1)</script> b')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('converts wiki links to spans', () => {
    const html = markdownToHtml('see [[Other Note|the note]]')
    expect(html).toContain('class="wiki-link"')
    expect(html).toContain('data-wiki="Other Note"')
    expect(html).toContain('>the note</span>')
  })

  it('renders fenced code blocks', () => {
    const html = markdownToHtml('```js\nconst x = 1\n```')
    expect(html).toContain('language-js')
    expect(html).toContain('const x = 1')
  })
})

describe('cleanAIResponse', () => {
  it('strips meta preamble lines', () => {
    const out = cleanAIResponse('Topic: foo\nGoal: bar\n## Real heading\nbody text')
    expect(out).toContain('## Real heading')
    expect(out).not.toContain('Topic:')
  })

  it('unwraps fenced markdown', () => {
    expect(cleanAIResponse('```markdown\n# Hi\n```')).toBe('# Hi')
  })
})
