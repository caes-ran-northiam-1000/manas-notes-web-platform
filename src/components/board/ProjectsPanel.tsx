import { useState } from 'react'
import { PanelLeft, MoreHorizontal, SquarePlus, Search, Users } from 'lucide-react'

export function ProjectsPanel({ onHide }: { onHide: () => void }) {
  const [query, setQuery] = useState('')
  return (
    <aside className="projects-panel">
      <div className="projects-head">
        <span className="projects-title">Projects</span>
        <button type="button" className="projects-icon-btn" aria-label="More">
          <MoreHorizontal size={16} />
        </button>
        <button type="button" className="projects-icon-btn" aria-label="New project">
          <SquarePlus size={16} />
        </button>
        <button type="button" className="projects-icon-btn" aria-label="Hide sidebar" onClick={onHide}>
          <PanelLeft size={16} />
        </button>
      </div>
      <div className="projects-search">
        <Search size={16} />
        <input
          placeholder="Filter projects"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="projects-scroll">
        <div className="projects-group">My Projects</div>
        <button type="button" className="project-item project-item--active">
          <span className="project-avatar">
            <Users size={14} />
          </span>
          <span className="project-name">Northiam&apos;s Team&apos;s Project</span>
        </button>
      </div>
    </aside>
  )
}
