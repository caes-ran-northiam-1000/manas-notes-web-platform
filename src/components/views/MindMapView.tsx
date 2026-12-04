import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { storeGet, storeSet } from '../../services/localStore'

interface Branch {
  id: string
  title: string
  color: string
  side: 'left' | 'right'
  children: string[]
}

const SEED: Branch[] = [
  { id: 'tasks', title: 'Tasks', color: '#1891ff', side: 'left', children: ['Open', 'In Progress', 'Done'] },
  { id: 'notes', title: 'Notes', color: '#8b5cf6', side: 'left', children: ['Dictionary', 'Templates'] },
  { id: 'docs', title: 'Documents', color: '#0e9e9b', side: 'right', children: ['Specs', 'Guides'] },
  { id: 'chat', title: 'Chat', color: '#f97316', side: 'right', children: ['Announcements', 'Threads'] },
  { id: 'ideas', title: 'Ideas', color: '#ec4899', side: 'right', children: ['Brainstorm', 'Roadmap'] },
]

const MM_KEY = 'meister-mindmap:v1'
const COLORS = ['#1891ff', '#8b5cf6', '#0e9e9b', '#f97316', '#ec4899', '#12b23a']

function loadMap(): { branches?: Branch[]; rootTitle?: string } {
  try {
    const raw = storeGet(MM_KEY)
    return raw ? (JSON.parse(raw) as { branches?: Branch[]; rootTitle?: string }) : {}
  } catch {
    return {}
  }
}

export default function MindMapView() {
  const [saved] = useState(loadMap)
  const [branches, setBranches] = useState<Branch[]>(() => (Array.isArray(saved.branches) && saved.branches.length ? saved.branches : SEED))
  const [rootTitle, setRootTitle] = useState(saved.rootTitle || "Northiam's Team's Project")

  useEffect(() => {
    try {
      storeSet(MM_KEY, JSON.stringify({ branches, rootTitle }))
    } catch {
      /* ignore */
    }
  }, [branches, rootTitle])

  const addChild = (id: string) => {
    const title = window.prompt('New node title')
    if (!title?.trim()) return
    setBranches((bs) =>
      bs.map((b) => (b.id === id ? { ...b, children: [...b.children, title.trim()] } : b)),
    )
  }

  const addBranch = () => {
    const title = window.prompt('Branch title')
    if (!title?.trim()) return
    const leftCount = branches.filter((b) => b.side === 'left').length
    const rightCount = branches.filter((b) => b.side === 'right').length
    setBranches((bs) => [
      ...bs,
      {
        id: `b-${Date.now().toString(36)}`,
        title: title.trim(),
        color: COLORS[bs.length % COLORS.length] ?? '#888',
        side: leftCount <= rightCount ? 'left' : 'right',
        children: [],
      },
    ])
  }

  const left = branches.filter((b) => b.side === 'left')
  const right = branches.filter((b) => b.side === 'right')

  const renderBranch = (b: Branch) => (
    <div key={b.id} className={`mm-branch mm-branch--${b.side}`}>
      <div className="mm-spine" />
      <div className="mm-children">
        {b.children.map((c) => (
          <span key={c} className="mm-child">{c}</span>
        ))}
        <button
          type="button"
          className="mm-add"
          aria-label={`Add to ${b.title}`}
          onClick={() => addChild(b.id)}
        >
          <Plus size={12} />
        </button>
      </div>
      <div className="mm-link" />
      <div className="mm-node" style={{ borderColor: b.color, color: b.color }}>
        {b.title}
      </div>
    </div>
  )

  return (
    <div className="view-page mm-page">
      <header className="view-head">
        <div>
          <h1>Mind map</h1>
          <p className="view-sub">Click + to add nodes. Double-click the root to rename.</p>
        </div>
        <button type="button" className="view-btn" onClick={addBranch}>
          <Plus size={15} /> Branch
        </button>
      </header>

      <div className="mm-canvas">
        <div className="mm-col mm-col--left">{left.map(renderBranch)}</div>
        <div className="mm-root-wrap">
          <div className="mm-root" onDoubleClick={() => {
            const t = window.prompt('Project name', rootTitle)
            if (t?.trim()) setRootTitle(t.trim())
          }}>
            {rootTitle}
          </div>
        </div>
        <div className="mm-col mm-col--right">{right.map(renderBranch)}</div>
      </div>
    </div>
  )
}
