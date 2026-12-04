import {
  Home,
  Search,
  Folder,
  ListChecks,
  BarChart3,
  FileText,
  Share2,
  Bell,
  CircleHelp,
  Trash2,
  Sparkles,
} from 'lucide-react'

export type RailView = 'home' | 'projects' | 'tasks' | 'reports' | 'ai' | 'notes' | 'maps' | 'trash' | 'settings'

interface RailItem {
  icon: React.ReactNode
  label: string
  view?: RailView
  active?: boolean
  onClick?: () => void
}

function RailButton({ icon, label, view, active, onClick }: RailItem) {
  return (
    <button
      type="button"
      className={`rail-item${active ? ' rail-item--active' : ''}`}
      title={label}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      data-view={view}
    >
      <span className="rail-icon">{icon}</span>
      <span className="rail-label">{label}</span>
    </button>
  )
}

interface Props {
  active: RailView
  onNavigate: (view: RailView) => void
  onSearch: () => void
  onAccount?: () => void
}

export default function SidebarRail({ active, onNavigate, onSearch, onAccount }: Props) {
  const go = (view: RailView) => () => onNavigate(view)
  return (
    <aside className="rail">
      <nav className="rail-nav" aria-label="Main">
        <RailButton icon={<Home size={20} strokeWidth={1.8} />} label="Home" view="home" active={active === 'home'} onClick={go('home')} />
        <RailButton icon={<Search size={20} strokeWidth={1.8} />} label="Search" onClick={onSearch} />
        <div className="rail-divider" />
        <RailButton icon={<Folder size={20} strokeWidth={1.8} />} label="Projects" view="projects" active={active === 'projects'} onClick={go('projects')} />
        <RailButton icon={<ListChecks size={20} strokeWidth={1.8} />} label="Tasks" view="tasks" active={active === 'tasks'} onClick={go('tasks')} />
        <RailButton icon={<BarChart3 size={20} strokeWidth={1.8} />} label="Reports" view="reports" active={active === 'reports'} onClick={go('reports')} />
        <RailButton icon={<Sparkles size={20} strokeWidth={1.8} />} label="AI" view="ai" active={active === 'ai'} onClick={go('ai')} />
        <div className="rail-divider" />
        <RailButton icon={<FileText size={20} strokeWidth={1.8} />} label="Notes" view="notes" active={active === 'notes'} onClick={go('notes')} />
        <RailButton icon={<Share2 size={20} strokeWidth={1.8} />} label="Mind Maps" view="maps" active={active === 'maps'} onClick={go('maps')} />
        <RailButton icon={<Trash2 size={20} strokeWidth={1.8} />} label="Trash" view="trash" active={active === 'trash'} onClick={go('trash')} />
      </nav>
      <div className="rail-bottom">
        <RailButton icon={<Bell size={20} strokeWidth={1.8} />} label="Notifications" />
        <RailButton icon={<CircleHelp size={20} strokeWidth={1.8} />} label="Help" />
        <button type="button" className="rail-avatar" title="Account" aria-label="Account" onClick={onAccount}>
          <span>N</span>
        </button>
      </div>
    </aside>
  )
}
