import { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Smile, PanelLeft, MoreHorizontal, Sparkles } from 'lucide-react'
import Toolbar from './Toolbar'
import EditorAIComposer, { type SuggestedEdit } from './EditorAIComposer'
import type { Note } from '../data/notes'
import { listNoteVersions, type NoteVersion } from '../services/noteVersions'
import { addNoteComment, listNoteComments, resolveNoteComment, type NoteComment } from '../services/noteComments'
import { clearPresence, heartbeatPresence } from '../services/presence'
import { markdownToHtml, normalizeEditorHtml } from '../utils/markdown'
import { highlightCodeBlocks } from '../utils/highlight'

interface Props {
  note: Note
  room?: string | null
  onTitleChange: (title: string) => void
  onContentChange: (html: string) => void
  onOpenAssistant?: () => void
  onOpenDiscussion?: () => void
  onToggleNotes?: () => void
}

const AI_EDIT_WIDGET_INNER = '<span class="ai-edit-tag">AI</span><button type="button" class="ai-accept" title="Accept">✓</button><button type="button" class="ai-reject" title="Reject">✕</button>'
const AI_EDIT_WIDGET_HTML = `<div class="ai-edit-widget" contenteditable="false">${AI_EDIT_WIDGET_INNER}</div>`
const AI_META_TEXT = /Topic:|Current Content:|Goal:|Constraints:|I should|Check:|Use Markdown|Keep the tone/i
const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function cleanPendingAISection(section: HTMLElement) {
  const widget = section.querySelector('.ai-edit-widget')
  const kids = Array.from(section.children).filter((child) => child !== widget)
  if (!AI_META_TEXT.test(section.textContent || '')) {
    if (!widget) section.insertAdjacentHTML('beforeend', AI_EDIT_WIDGET_HTML)
    return
  }

  let start = 0
  while (start < kids.length && /^(UL|OL)$/.test(kids[start].tagName)) start++
  const removed = kids.slice(0, start).map((child) => child.outerHTML).join('')
  const heading = removed.match(/##\s+([^<\n]+)/)?.[1]?.trim()
  const kept = kids.slice(start).map((child) => child.outerHTML).join('')
  const headingHtml = heading ? `<h2>${escapeHtml(heading)}</h2>` : ''
  section.innerHTML = headingHtml + kept + (widget ? widget.outerHTML : AI_EDIT_WIDGET_HTML)
}

function ensurePendingAISections(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('section.ai-edit--pending[data-edit-id]').forEach(cleanPendingAISection)
}

export default function Editor({ note, onTitleChange, onContentChange, onOpenAssistant, onOpenDiscussion, onToggleNotes }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const editableRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pendingRestore = useRef<Map<string, string>>(new Map())
  const [title, setTitle] = useState(note.title)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadedFor = useRef<string | null>(null)
  const [versions, setVersions] = useState<NoteVersion[]>([])
  const [comments, setComments] = useState<NoteComment[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [showComments, setShowComments] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    setVersions(listNoteVersions(note.id))
    setComments(listNoteComments(note.id))
  }, [note.id, note.contentHtml, note.title])

  useEffect(() => {
    const beat = () => heartbeatPresence(note.id, note.title || 'Untitled')
    beat()
    const t = setInterval(beat, 2000)
    return () => {
      clearInterval(t)
      clearPresence()
    }
  }, [note.id, note.title])

  useEffect(() => {
    if (loadedFor.current !== note.id && bodyRef.current) {
      const body = bodyRef.current
      body.innerHTML = note.contentHtml
      ensurePendingAISections(body)
      loadedFor.current = note.id
      void highlightCodeBlocks(body)
    }
  }, [note.id, note.contentHtml])

  const insertHtml = (html: string) => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0)
      range.deleteContents()
      const tmp = document.createElement('div')
      tmp.innerHTML = html
      const frag = document.createDocumentFragment()
      while (tmp.firstChild) frag.appendChild(tmp.firstChild)
      range.insertNode(frag)
      bodyRef.current?.focus()
    } else if (bodyRef.current) {
      bodyRef.current.insertAdjacentHTML('beforeend', html)
      bodyRef.current.focus()
    }
  }

  const looksLikeMarkdown = (text: string) =>
    /^\s*(#{1,6}\s|>\s?|[-*+]\s|\d+[.)]\s|```|\|.*\||(-{3,}|\*{3,}|_{3,})$)/m.test(text)

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData('text/html')
    if (html && /<p[\s>]/i.test(html) && html.length < 250000 && !/<html|<!doctype/i.test(html)) {
      const normalized = normalizeEditorHtml(html)
      if (normalized !== html) {
        e.preventDefault()
        insertHtml(normalized)
        handleInput()
        setTimeout(() => void highlightCodeBlocks(bodyRef.current), 0)
        return
      }
    }
    const text = e.clipboardData.getData('text/plain')
    if (!text || !looksLikeMarkdown(text)) return
    e.preventDefault()
    insertHtml(markdownToHtml(text))
    handleInput()
    setTimeout(() => void highlightCodeBlocks(bodyRef.current), 0)
  }

  const convertMarkdownBlock = () => {
    const sel = window.getSelection()
    if (!sel?.anchorNode) return
    const el = sel.anchorNode.nodeType === Node.ELEMENT_NODE ? (sel.anchorNode as HTMLElement) : sel.anchorNode.parentElement
    const block = el?.closest('p,div') as HTMLElement | null
    if (!block || block.closest('pre,table')) return
    const text = (block.textContent || '').trim()
    if (!/^(#{1,6}\s|>\s?|[-*+]\s|\d+[.)]\s|```|(-{3,}|\*{3,}|_{3,})$)/.test(text)) return
    const html = markdownToHtml(text)
    if (!html || html === text) return
    const tmp = document.createElement('div')
    tmp.innerHTML = html
    const node = tmp.firstElementChild as HTMLElement | null
    if (!node) return
    block.replaceWith(node)
    const range = document.createRange()
    range.selectNodeContents(node)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
  }

  const handleInput = () => {
    convertMarkdownBlock()
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      onContentChange(bodyRef.current?.innerHTML ?? '')
    }, 400)
  }

  const handleTitle = (value: string) => {
    setTitle(value)
    onTitleChange(value)
  }

  const exportMd = () => {
    const text = note.contentHtml
      .replace(/<\/(p|h[1-6]|li|ul|ol|div)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    const blob = new Blob([`# ${title || 'Untitled'}\n\n${text}\n`], { type: 'text/markdown' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${(title || 'note').replace(/[^\w-]+/g, '-').toLowerCase()}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const reloadMeta = () => {
    setVersions(listNoteVersions(note.id))
    setComments(listNoteComments(note.id))
  }

  const restoreVersion = (v: NoteVersion) => {
    if (bodyRef.current) bodyRef.current.innerHTML = v.contentHtml
    onTitleChange(v.title)
    onContentChange(v.contentHtml)
    reloadMeta()
  }

  const addComment = () => {
    const quote = window.getSelection()?.toString().trim() || ''
    const text = window.prompt(quote ? `Comment on “${quote.slice(0, 80)}”` : 'Comment on this note')?.trim()
    if (!text) return
    addNoteComment(note.id, quote || 'note', text)
    reloadMeta()
    setShowComments(true)
  }

  const getEditorText = () => bodyRef.current?.innerText ?? note.contentHtml.replace(/<[^>]*>/g, ' ')

  const getSelectionText = () => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount || !bodyRef.current) return ''
    const node = sel.anchorNode
    if (!node || !bodyRef.current.contains(node)) return ''
    return sel.toString().trim()
  }

  const getSelectedHtml = () => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount || !bodyRef.current) return ''
    const node = sel.anchorNode
    if (!node || !bodyRef.current.contains(node)) return ''
    const div = document.createElement('div')
    div.appendChild(sel.getRangeAt(0).cloneContents())
    return div.innerHTML
  }

  const placeAtCaret = (node: HTMLElement) => {
    const body = bodyRef.current
    if (!body) return
    const sel = window.getSelection()
    let range: Range | null = null
    if (sel && sel.rangeCount) {
      const r = sel.getRangeAt(0)
      if (body.contains(r.commonAncestorContainer)) range = r
    }
    if (!range) {
      range = document.createRange()
      range.selectNodeContents(body)
      range.collapse(false)
    }
    range.deleteContents()
    range.insertNode(node)
    const after = document.createRange()
    after.setStartAfter(node)
    after.collapse(true)
    if (sel) {
      sel.removeAllRanges()
      sel.addRange(after)
    }
  }

  const beginStreamEdit = (id: string, mode: 'append' | 'replace' = 'append') => {
    const body = bodyRef.current
    if (!body || body.querySelector(`[data-edit-id="${id}"]`)) return
    const restore = getSelectedHtml()
    if (restore) pendingRestore.current.set(id, restore)
    if (mode === 'replace') body.innerHTML = ''
    const section = document.createElement('section')
    section.className = 'ai-edit ai-edit--pending'
    section.dataset.editId = id
    placeAtCaret(section)
  }

  const updateStreamEdit = (id: string, html: string) => {
    const el = bodyRef.current?.querySelector(`[data-edit-id="${id}"]`)
    if (el) el.innerHTML = html
  }

  const finishStreamEdit = (edit: SuggestedEdit) => {
    updateStreamEdit(edit.id, edit.html)
    const el = bodyRef.current?.querySelector(`[data-edit-id="${edit.id}"]`) as HTMLElement | null
    if (el) {
      el.classList.remove('ai-edit', 'ai-edit--pending')
      el.removeAttribute('data-edit-id')
      el.querySelector('.ai-edit-widget')?.remove()
      pendingRestore.current.delete(edit.id)
    }
    handleInput()
  }

  const acceptEdit = (id: string) => {
    const el = bodyRef.current?.querySelector(`[data-edit-id="${id}"]`) as HTMLElement | null
    if (el) {
      el.classList.remove('ai-edit', 'ai-edit--pending')
      el.removeAttribute('data-edit-id')
      el.querySelector('.ai-edit-widget')?.remove()
    }
    handleInput()
  }

  const rejectEdit = (id: string) => {
    const el = bodyRef.current?.querySelector(`[data-edit-id="${id}"]`) as HTMLElement | null
    const restore = pendingRestore.current.get(id)
    pendingRestore.current.delete(id)
    if (el && restore) el.outerHTML = restore
    else el?.remove()
    handleInput()
  }

  const focusEditorEnd = () => {
    const body = bodyRef.current
    if (!body) return
    body.focus()
    const range = document.createRange()
    range.selectNodeContents(body)
    range.collapse(false)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const accept = target.closest('.ai-accept')
    const reject = target.closest('.ai-reject')
    if (!accept && !reject) {
      if (e.target === bodyRef.current) {
        const sel = window.getSelection()
        if (!sel || sel.isCollapsed) {
          e.preventDefault()
          focusEditorEnd()
        }
      }
      return
    }
    e.preventDefault()
    const host = (accept ?? reject)?.closest('[data-edit-id]') as HTMLElement | null
    const id = host?.dataset.editId
    if (!id) return
    if (accept) acceptEdit(id)
    else rejectEdit(id)
  }

  const handleBlankClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const sel = window.getSelection()
    if (sel && sel.rangeCount && !sel.isCollapsed) return
    focusEditorEnd()
  }

  const logAIExchange = (user: string, assistant: string, provider: string, model: string) => {
    try {
      const raw = localStorage.getItem('meister-ai-panel:v2')
      const parsed = raw ? JSON.parse(raw) : {}
      const messages = Array.isArray(parsed.messages) ? parsed.messages : []
      const now = Date.now().toString(36)
      messages.push(
        { id: `log-u-${now}`, role: 'user', text: user },
        { id: `log-a-${now}`, role: 'assistant', text: assistant, provider, model },
      )
      localStorage.setItem('meister-ai-panel:v2', JSON.stringify({ ...parsed, messages: messages.slice(-80) }))
    } catch {
      /* ignore */
    }
  }

  const runEditCommand = (command: 'undo' | 'redo') => {
    editableRef.current?.focus()
    document.execCommand(command, false)
  }

  const shareNote = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#note-${note.id}`)
    } catch {
      /* clipboard unavailable */
    }
  }

  const updateScrollFade = () => {
    const el = scrollRef.current
    if (!el) return
    const top = el.scrollTop > 8 ? 28 : 0
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight > 8 ? 28 : 0
    el.style.setProperty('--scroll-fade-top', `${top}px`)
    el.style.setProperty('--scroll-fade-bottom', `${bottom}px`)
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    updateScrollFade()
    const ro = new ResizeObserver(updateScrollFade)
    ro.observe(el)
    const inner = el.querySelector('.editor-inner')
    if (inner) ro.observe(inner)
    window.addEventListener('resize', updateScrollFade)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', updateScrollFade)
    }
  }, [note.id, note.contentHtml])

  useEffect(() => {
    if (!moreOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('.topbar-more')) return
      setMoreOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [moreOpen])

  return (
    <section className="editor" aria-label="Note editor">
      <div className="editor-topbar">
        <div className="topbar-inner">
          <button type="button" className="topbar-btn" aria-label="Toggle pages" data-side-toggle onClick={onToggleNotes}>
            <PanelLeft size={20} strokeWidth={1.8} />
          </button>
          <Toolbar editableRef={editableRef} onOpenAssistant={onOpenAssistant} onOpenDiscussion={onOpenDiscussion} />
          <div className="topbar-actions">
            <button type="button" className="toolbar-btn toolbar-btn--assistant" title="Assistant" aria-label="Assistant" onClick={onOpenAssistant}>
              <Sparkles size={18} strokeWidth={1.8} />
            </button>
            <div className="topbar-more">
              <button
                type="button"
                className="topbar-btn"
                aria-label="More options"
                aria-expanded={moreOpen}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <MoreHorizontal size={20} strokeWidth={1.8} />
              </button>
              {moreOpen && (
                <div className="toolbar-menu topbar-menu" role="menu" onMouseDown={(e) => e.preventDefault()}>
                  <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); exportMd() }}>Export Markdown</button>
                  <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); void shareNote() }}>Share</button>
                  <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); runEditCommand('undo') }}>Undo</button>
                  <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); runEditCommand('redo') }}>Redo</button>
                  <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); reloadMeta(); setShowHistory((v) => !v) }}>History{versions.length ? ` (${versions.length})` : ''}</button>
                  <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); reloadMeta(); setShowComments((v) => !v) }}>Comments</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="editor-scroll" ref={scrollRef} onClick={handleBlankClick} onScroll={updateScrollFade}>
        <div className="editor-inner" onClick={handleBlankClick}>
          <div className="editor-meta">
            <button type="button" className="meta-btn">
              <ImageIcon size={18} strokeWidth={1.8} />
              <span>Add cover</span>
            </button>
            <button type="button" className="meta-btn">
              <Smile size={18} strokeWidth={1.8} />
              <span>Add icon</span>
            </button>
          </div>

          <input
            className="editor-title"
            value={title}
            onChange={(e) => handleTitle(e.target.value)}
            placeholder="New Page"
            aria-label="Note title"
            maxLength={255}
          />

          <div
            ref={(el) => {
              bodyRef.current = el
              editableRef.current = el
            }}
            className="editor-body"
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            onInput={handleInput}
            onPaste={handlePaste}
            onBlur={() => void highlightCodeBlocks(bodyRef.current)}
            onClick={handleEditorClick}
          />
        </div>
      </div>

      {showHistory && (
        <div className="editor-panel">
          <div className="editor-panel__head"><strong>Version timeline</strong><button type="button" onClick={() => setShowHistory(false)}>Close</button></div>
          {versions.length ? versions.slice(0, 12).map((v) => (
            <button key={v.id} type="button" className="editor-panel__row" onClick={() => restoreVersion(v)}>
              <span>{new Date(v.ts).toLocaleString()}</span>
              <small>{v.title} · {v.contentHtml.length} chars{v.rev ? ` · rev ${v.rev}` : ''}</small>
            </button>
          )) : <p className="editor-panel__empty">No versions yet — edits are snapshotted automatically.</p>}
        </div>
      )}

      {showComments && (
        <div className="editor-panel">
          <div className="editor-panel__head"><strong>Comments</strong><span><button type="button" onClick={addComment}>Add</button><button type="button" onClick={() => setShowComments(false)}>Close</button></span></div>
          {comments.length ? comments.map((c) => (
            <div key={c.id} className={`editor-panel__row editor-panel__row--comment${c.resolved ? ' editor-panel__row--resolved' : ''}`}>
              <span>{c.quote ? `“${c.quote.slice(0, 80)}”` : 'Note'}</span>
              <small>{c.text}</small>
              <button type="button" onClick={() => { resolveNoteComment(note.id, c.id, !c.resolved); reloadMeta() }}>{c.resolved ? 'Reopen' : 'Resolve'}</button>
            </div>
          )) : <p className="editor-panel__empty">Select text and add a comment to anchor feedback.</p>}
        </div>
      )}

      <EditorAIComposer
        noteTitle={title || note.title}
        comments={comments}
        getText={getEditorText}
        getSelection={getSelectionText}
        onBeginEdit={beginStreamEdit}
        onUpdateEdit={updateStreamEdit}
        onFinishEdit={finishStreamEdit}
        onCancelEdit={rejectEdit}
        onLog={logAIExchange}
      />

    </section>
  )
}
