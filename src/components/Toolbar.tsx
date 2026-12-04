import { useEffect, useRef, useState } from 'react'
import {
  Type,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Link,
  Highlighter,
  MessageSquare,
} from 'lucide-react'
import { toggleInline, toggleMark, createLink, formatBlock, toggleList, insertHorizontalRule, INLINE_TAGS } from '../utils/editorCommands'

interface Props {
  editableRef?: React.RefObject<HTMLDivElement | null>
  onOpenAssistant?: () => void
  onOpenDiscussion?: () => void
}

function editorRoot(editableRef?: React.RefObject<HTMLDivElement | null>): HTMLElement | null {
  return editableRef?.current ?? document.querySelector<HTMLElement>('.editor-body')
}

export default function Toolbar({ editableRef, onOpenDiscussion }: Props) {
  const [blockOpen, setBlockOpen] = useState(false)
  const [blockLabel, setBlockLabel] = useState('Text')
  const blockRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!blockOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (!blockRef.current?.contains(e.target as Node)) setBlockOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBlockOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [blockOpen])

  const focusEditor = () => {
    editorRoot(editableRef)?.focus()
  }

  const run = (fn: (root: HTMLElement) => void) => {
    const root = editorRoot(editableRef)
    if (!root) return
    fn(root)
    focusEditor()
  }

  const applyBlock = (label: string, fn: (root: HTMLElement) => void) => {
    setBlockLabel(label)
    setBlockOpen(false)
    run(fn)
  }

  const addLink = () => {
    const url = window.prompt('Enter URL')
    if (url) run((root) => createLink(root, url))
  }

  const btn = 'toolbar-btn'

  return (
    <div
      className="toolbar"
      role="toolbar"
      aria-label="Formatting"
      style={blockOpen ? { overflow: 'visible' } : undefined}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement
        if (target.closest('button')) e.preventDefault()
      }}
    >
      <div className="toolbar-block" ref={blockRef}>
        <button
          type="button"
          className={`${btn} toolbar-block__trigger`}
          onClick={() => setBlockOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={blockOpen}
        >
          <Type size={18} strokeWidth={1.8} />
          <span>{blockLabel}</span>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden>
            <path d="M2 3.5 5 6.5 8 3.5" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </svg>
        </button>
        {blockOpen && (
          <div className="toolbar-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => applyBlock('Text', (r) => formatBlock(r, 'p'))}>
              Text
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Heading 1', (r) => formatBlock(r, 'h1'))}>
              Heading 1
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Heading 2', (r) => formatBlock(r, 'h2'))}>
              Heading 2
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Heading 3', (r) => formatBlock(r, 'h3'))}>
              Heading 3
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Quote', (r) => formatBlock(r, 'blockquote'))}>
              Quote
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Code block', (r) => formatBlock(r, 'pre'))}>
              Code block
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Divider', (r) => insertHorizontalRule(r))}>
              Divider
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Bulleted list', (r) => toggleList(r, false))}>
              Bulleted list
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Numbered list', (r) => toggleList(r, true))}>
              Numbered list
            </button>
          </div>
        )}
      </div>

      {(['bold', 'italic', 'underline', 'strikeThrough'] as const).map((cmd) => {
        const icons = { bold: Bold, italic: Italic, underline: Underline, strikeThrough: Strikethrough }
        const Icon = icons[cmd]
        const label = cmd === 'strikeThrough' ? 'Strikethrough' : cmd[0]!.toUpperCase() + cmd.slice(1)
        return (
          <button
            key={cmd}
            type="button"
            className={btn}
            title={label}
            aria-label={label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run((root) => toggleInline(root, INLINE_TAGS[cmd]!))}
          >
            <Icon size={18} strokeWidth={1.8} />
          </button>
        )
      })}

      <span className="toolbar-sep" />

      <button type="button" className={btn} title="Code" aria-label="Code" onMouseDown={(e) => e.preventDefault()} onClick={() => run((root) => toggleInline(root, 'code', 'doc-inline-code'))}>
        <Code size={18} strokeWidth={1.8} />
      </button>

      <span className="toolbar-sep" />

      <button type="button" className={btn} title="Link" aria-label="Link" onClick={addLink}>
        <Link size={18} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        className={btn}
        title="Highlight"
        aria-label="Highlight"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run((root) => toggleMark(root))}
      >
        <Highlighter size={18} strokeWidth={1.8} />
      </button>

      <span className="toolbar-sep" />

      <button type="button" className={btn} title="Discussion" aria-label="Discussion" onClick={onOpenDiscussion}>
        <MessageSquare size={18} strokeWidth={1.8} />
      </button>
    </div>
  )
}
