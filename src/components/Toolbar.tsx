import { useState } from 'react'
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

interface Props {
  editableRef?: React.RefObject<HTMLDivElement | null>
  onOpenAssistant?: () => void
  onOpenDiscussion?: () => void
}

function exec(cmd: string, value?: string) {
  document.execCommand(cmd, false, value)
}

function wrapSelection(tag: string, className?: string) {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || !sel.rangeCount) return
  const range = sel.getRangeAt(0)
  const el = document.createElement(tag)
  if (className) el.className = className
  try {
    range.surroundContents(el)
  } catch {
    el.appendChild(range.extractContents())
    range.insertNode(el)
  }
  sel.removeAllRanges()
}

function unwrapSelection(tag: string) {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return
  const node = sel.anchorNode
  const parent = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement
  const target = parent?.closest(tag)
  if (target && target.parentNode) {
    while (target.firstChild) target.parentNode.insertBefore(target.firstChild, target)
    target.parentNode.removeChild(target)
  }
}

export default function Toolbar({ editableRef, onOpenDiscussion }: Props) {
  const [blockOpen, setBlockOpen] = useState(false)
  const [blockLabel, setBlockLabel] = useState('Text')

  const focusEditor = () => {
    const el = editableRef?.current ?? document.querySelector<HTMLElement>('.editor-body')
    el?.focus()
  }

  const applyBlock = (label: string, cmd: string, value?: string) => {
    setBlockLabel(label)
    setBlockOpen(false)
    exec(cmd, value)
    focusEditor()
  }

  const addLink = () => {
    const url = window.prompt('Enter URL')
    if (url) exec('createLink', url)
    focusEditor()
  }

  const toggleCode = () => {
    const sel = window.getSelection()
    const node = sel?.anchorNode
    const parent = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement
    if (parent?.closest('code')) unwrapSelection('code')
    else wrapSelection('code', 'doc-inline-code')
    focusEditor()
  }

  const btn = 'toolbar-btn'

  return (
    <div
      className="toolbar"
      role="toolbar"
      aria-label="Formatting"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement
        if (target.closest('button')) e.preventDefault()
      }}
    >
      <div className="toolbar-block">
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
            <button type="button" role="menuitem" onClick={() => applyBlock('Text', 'formatBlock', 'p')}>
              Text
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Heading 1', 'formatBlock', 'h1')}>
              Heading 1
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Heading 2', 'formatBlock', 'h2')}>
              Heading 2
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Heading 3', 'formatBlock', 'h3')}>
              Heading 3
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Quote', 'formatBlock', 'blockquote')}>
              Quote
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Code block', 'formatBlock', 'pre')}>
              Code block
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Divider', 'insertHorizontalRule')}>
              Divider
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Bulleted list', 'insertUnorderedList')}>
              Bulleted list
            </button>
            <button type="button" role="menuitem" onClick={() => applyBlock('Numbered list', 'insertOrderedList')}>
              Numbered list
            </button>
          </div>
        )}
      </div>

      <button type="button" className={btn} title="Bold" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')}>
        <Bold size={18} strokeWidth={1.8} />
      </button>
      <button type="button" className={btn} title="Italic" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')}>
        <Italic size={18} strokeWidth={1.8} />
      </button>
      <button type="button" className={btn} title="Underline" aria-label="Underline" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')}>
        <Underline size={18} strokeWidth={1.8} />
      </button>
      <button type="button" className={btn} title="Strikethrough" aria-label="Strikethrough" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')}>
        <Strikethrough size={18} strokeWidth={1.8} />
      </button>

      <span className="toolbar-sep" />

      <button type="button" className={btn} title="Code" aria-label="Code" onMouseDown={(e) => e.preventDefault()} onClick={toggleCode}>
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
        onClick={() => {
          exec('hiliteColor', '#FFEA8F')
          focusEditor()
        }}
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
