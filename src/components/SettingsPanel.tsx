import { useEffect, useState } from 'react'
import { Bell, Copy, Cpu, FolderOpen, Keyboard, Moon, Palette, Sparkles, Sun, UserRound, X } from 'lucide-react'
import { fetchAIProviders, loadAIStyle, loadFallbackEnabled, loadPresets, saveAIStyle, saveFallbackEnabled, type AIProvider } from '../services/ai'
import { storeGet, storeSet } from '../services/localStore'

interface Props {
  open: boolean
  onClose: () => void
  room?: string | null
  noteCount: number
  syncStatus?: string
  onOpenAssistant?: () => void
}

const ACCENTS = [
  { id: 'blue', label: 'Ocean', value: '#1891ff' },
  { id: 'violet', label: 'Iris', value: '#7c5cd6' },
  { id: 'green', label: 'Jade', value: '#12b23a' },
  { id: 'amber', label: 'Amber', value: '#d97706' },
  { id: 'rose', label: 'Rose', value: '#e11d48' },
]

const SETTINGS_KEY = 'meister-settings:v1'
const THEME_KEY = 'meister-theme:v1'

function loadAccent(): string {
  try {
    const raw = storeGet(SETTINGS_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return ACCENTS.some((a) => a.value === parsed.accent) ? parsed.accent : ACCENTS[0]!.value
  } catch {
    return ACCENTS[0]!.value
  }
}

function loadTheme(): 'light' | 'dark' {
  try {
    return storeGet(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export default function SettingsPanel({ open, onClose, room, noteCount, syncStatus = 'synced', onOpenAssistant }: Props) {
  const [accent, setAccent] = useState(loadAccent)
  const [theme, setTheme] = useState(loadTheme)
  const [fallback, setFallback] = useState(loadFallbackEnabled)
  const [aiStyle, setAiStyle] = useState(loadAIStyle)
  const [providers, setProviders] = useState<AIProvider[]>([])
  const [presetCount, setPresetCount] = useState(loadPresets().length)

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent)
    document.documentElement.style.setProperty('--accent-dark', accent)
    try {
      const raw = storeGet(SETTINGS_KEY)
      const parsed = raw ? JSON.parse(raw) : {}
      storeSet(SETTINGS_KEY, JSON.stringify({ ...parsed, accent }))
    } catch {
      /* ignore */
    }
  }, [accent])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      storeSet(THEME_KEY, theme)
    } catch {
      /* ignore */
    }
  }, [theme])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    fetchAIProviders()
      .then((list) => !cancelled && setProviders(list))
      .catch(() => !cancelled && setProviders([]))
    setPresetCount(loadPresets().length)
    return () => {
      cancelled = true
    }
  }, [open])

  if (!open) return null

  const copyRoom = () => {
    if (!room) return
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(room)}`
    void navigator.clipboard?.writeText(url)
  }

  return (
    <div className="settings-scrim" role="presentation" onClick={onClose}>
      <aside className="settings-panel" role="dialog" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <header className="settings-head">
          <div className="settings-brand">
            <span className="settings-avatar"><UserRound size={18} /></span>
            <div>
              <strong>Manas Notes 2026</strong>
              <span>Local-first workspace</span>
            </div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label="Close settings"><X size={18} /></button>
        </header>

        <div className="settings-scroll">
          <section className="settings-card">
            <div className="settings-card__head"><UserRound size={16} /><h3>Account</h3></div>
            <div className="settings-profile">
              <span className="settings-avatar settings-avatar--lg">N</span>
              <div>
                <strong>Local user</strong>
                <span>{room ? `Room · ${room}` : 'Personal workspace'}</span>
              </div>
            </div>
            <div className="settings-chips">
              <span>{noteCount} notes</span>
              <span className={`settings-chip--${syncStatus}`}>{syncStatus}</span>
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card__head"><Palette size={16} /><h3>Appearance</h3></div>
            <div className="settings-theme">
              <button type="button" className={`settings-theme__btn${theme === 'light' ? ' settings-theme__btn--on' : ''}`} onClick={() => setTheme('light')}>
                <Sun size={15} /> Daylight
              </button>
              <button type="button" className={`settings-theme__btn${theme === 'dark' ? ' settings-theme__btn--on' : ''}`} onClick={() => setTheme('dark')}>
                <Moon size={15} /> Dark
              </button>
            </div>
            <p className="settings-copy">Accent color for the workspace.</p>
            <div className="settings-swatches">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`settings-swatch${accent === a.value ? ' settings-swatch--on' : ''}`}
                  style={{ background: a.value }}
                  title={a.label}
                  aria-label={a.label}
                  onClick={() => setAccent(a.value)}
                />
              ))}
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card__head"><Cpu size={16} /><h3>AI providers</h3></div>
            <div className="settings-providers">
              {providers.length ? providers.map((p) => (
                <div key={p.id} className="settings-provider">
                  <span className={`settings-dot${p.health?.ok ?? p.available ? ' settings-dot--ok' : ''}`} />
                  <div>
                    <strong>{p.label}</strong>
                    <span>{p.available ? `${p.models.length} models · ${p.latencyMs ?? p.health?.latencyMs ?? 0}ms` : p.error || 'unavailable'}</span>
                  </div>
                </div>
              )) : <p className="settings-copy">Loading provider status…</p>}
            </div>
            <div className="settings-field">
              <span>AI style rules</span>
              <textarea
                className="settings-style"
                value={aiStyle}
                rows={6}
                onChange={(e) => {
                  setAiStyle(e.target.value)
                  saveAIStyle(e.target.value)
                }}
              />
            </div>
            <div className="settings-row">
              <div>
                <strong>Fallback chain</strong>
                <span>Try next available provider if the selected one fails.</span>
              </div>
              <button
                type="button"
                className={`settings-toggle${fallback ? ' settings-toggle--on' : ''}`}
                onClick={() => {
                  const next = !fallback
                  setFallback(next)
                  saveFallbackEnabled(next)
                }}
                aria-pressed={fallback}
              />
            </div>
            <div className="settings-row">
              <div><strong>Presets</strong><span>{presetCount} saved model presets</span></div>
              {onOpenAssistant && <button type="button" className="settings-action" onClick={onOpenAssistant}><Sparkles size={14} /> Open assistant</button>}
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card__head"><FolderOpen size={16} /><h3>Workspace</h3></div>
            <div className="settings-row">
              <div><strong>Notes sync</strong><span>File-backed in the project notes folder.</span></div>
            </div>
            {room && (
              <div className="settings-row">
                <div><strong>Room</strong><span>{room}</span></div>
                <button type="button" className="settings-action" onClick={copyRoom}><Copy size={14} /> Copy link</button>
              </div>
            )}
          </section>

          <section className="settings-card">
            <div className="settings-card__head"><Keyboard size={16} /><h3>Shortcuts</h3></div>
            <div className="settings-shortcuts">
              <span><kbd>⌘K</kbd> Search everything</span>
              <span><kbd>Esc</kbd> Close panels</span>
              <span><kbd>Enter</kbd> Send AI message</span>
              <span><Bell size={13} /> Notifications are local-only for now</span>
            </div>
          </section>
        </div>
      </aside>
    </div>
  )
}
