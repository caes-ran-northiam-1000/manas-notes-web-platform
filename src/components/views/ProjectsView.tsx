import { FolderKanban, Plus, ArrowRight, Users } from 'lucide-react'
import { type BoardState } from '../../data/tasks'
import type { RailView } from '../SidebarRail'

interface ProjectCard {
  id: string
  name: string
  color: string
  members: string[]
  open: number
  done: number
  total: number
  real?: boolean
}

interface Props {
  board: BoardState
  onNavigate: (view: RailView) => void
}

export default function ProjectsView({ board, onNavigate }: Props) {
  const realOpen = board.tasks.filter((t) => !t.done).length
  const realDone = board.tasks.filter((t) => t.done).length

  const projects: ProjectCard[] = [
    {
      id: 'real',
      name: "Northiam's Team's Project",
      color: '#1891ff',
      members: ['NR', 'AM', 'JT'],
      open: realOpen,
      done: realDone,
      total: board.tasks.length,
      real: true,
    },
    {
      id: 'redesign',
      name: 'Website Redesign',
      color: '#8b5cf6',
      members: ['SA', 'MK'],
      open: 8,
      done: 12,
      total: 20,
    },
    {
      id: 'q4',
      name: 'Q4 Marketing Campaign',
      color: '#f97316',
      members: ['NR', 'LP'],
      open: 5,
      done: 9,
      total: 14,
    },
    {
      id: 'mobile',
      name: 'Mobile App v2',
      color: '#12b23a',
      members: ['DK', 'JT', 'AM', 'SA'],
      open: 14,
      done: 6,
      total: 20,
    },
    {
      id: 'docs',
      name: 'API Documentation',
      color: '#0e9e9b',
      members: ['MK'],
      open: 3,
      done: 7,
      total: 10,
    },
    {
      id: 'goals',
      name: 'Personal Goals 2026',
      color: '#ec4899',
      members: ['NR'],
      open: 6,
      done: 4,
      total: 10,
    },
  ]

  const openProject = (p: ProjectCard) => {
    if (p.real) onNavigate('tasks')
  }

  return (
    <div className="view-page">
      <header className="view-head">
        <div>
          <h1>Projects</h1>
          <p className="view-sub">{projects.length} projects across your workspace.</p>
        </div>
        <button type="button" className="view-btn view-btn--primary">
          <Plus size={16} /> New project
        </button>
      </header>

      <div className="project-grid">
        {projects.map((p) => {
          const pct = p.total ? Math.round((p.done / p.total) * 100) : 0
          return (
            <button
              key={p.id}
              type="button"
              className={`project-card${p.real ? ' project-card--real' : ''}`}
              onClick={() => openProject(p)}
            >
              <div className="project-card__top">
                <span className="project-card__icon" style={{ background: `${p.color}1a`, color: p.color }}>
                  <FolderKanban size={22} />
                </span>
                <span className="project-card__members">
                  {p.members.slice(0, 4).map((m) => (
                    <span key={m} className="member-avatar">{m}</span>
                  ))}
                </span>
              </div>
              <div className="project-card__name">{p.name}</div>
              <div className="project-card__stats">
                <span>{p.open} open</span>
                <span className="dot">·</span>
                <span>{p.done} done</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pct}%`, background: p.color }} />
              </div>
              <div className="project-card__foot">
                <span>{pct}% complete</span>
                {p.real && (
                  <span className="view-link">
                    Open board <ArrowRight size={14} />
                  </span>
                )}
              </div>
            </button>
          )
        })}
      </div>

      <section className="panel-card panel-card--wide">
        <div className="panel-card__head">
          <h2>Teams</h2>
          <Users size={16} className="muted" />
        </div>
        <div className="team-row">
          {['Northiam Ran', 'Alex Meyer', 'Jordan Tate', 'Sam Ali', 'Lena Park'].map((name, i) => (
            <div key={name} className="team-member">
              <span className="member-avatar member-avatar--lg" style={{ background: `hsl(${200 + i * 40} 60% 45%)` }}>
                {name.split(' ').map((w) => w[0]).join('')}
              </span>
              <span>{name}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
