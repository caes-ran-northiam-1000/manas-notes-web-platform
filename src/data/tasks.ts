import { storeGet } from '../services/localStore'
export type SectionColor = 'teal' | 'blue' | 'violet' | 'green' | 'orange' | 'pink' | 'gray'
export type SectionIcon = 'bulb' | 'wave' | 'check' | 'star' | 'flag' | 'bolt'

export interface TaskSection {
  id: string
  title: string
  color: SectionColor
  icon: SectionIcon
}

export interface TaskPin {
  id: string
  name: string
  color: string
  isFocus?: boolean
}

export interface TaskItem {
  id: string
  title: string
  done?: boolean
  tag?: string
  assignee?: string
  sectionId: string
  dueDate?: string // ISO yyyy-mm-dd
  /** Recurrence rule: 'daily' | 'weekly' | 'monthly' | 'weekdays' */
  repeat?: 'daily' | 'weekly' | 'monthly' | 'weekdays'
  /** Id of the note this task was extracted from (bidirectional link). */
  sourceNoteId?: string
  priority?: 'low' | 'medium' | 'high'
  checklist?: { id: string; text: string; done: boolean }[]
  description?: string
  pinId?: string
  trashed?: boolean
  trashedAt?: number
  createdAt?: number
  updatedAt?: number
  doneAt?: number
}

export interface BoardState {
  sections: TaskSection[]
  tasks: TaskItem[]
  pins?: TaskPin[]
}

export const SECTION_COLORS: Record<SectionColor, { bar: string; tint: string }> = {
  teal: { bar: '#0e9e9b', tint: 'rgba(14, 158, 155, 0.08)' },
  blue: { bar: '#3b82f6', tint: 'rgba(59, 130, 246, 0.08)' },
  violet: { bar: '#8b5cf6', tint: 'rgba(139, 92, 246, 0.08)' },
  green: { bar: '#22c55e', tint: 'rgba(34, 197, 94, 0.08)' },
  orange: { bar: '#f97316', tint: 'rgba(249, 115, 22, 0.08)' },
  pink: { bar: '#ec4899', tint: 'rgba(236, 72, 153, 0.08)' },
  gray: { bar: '#8a8aab', tint: 'rgba(138, 138, 171, 0.08)' },
}

export const COLOR_ORDER: SectionColor[] = ['teal', 'blue', 'violet', 'green', 'orange', 'pink', 'gray']

function isoIn(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export const BOARD_KEY = 'meister-board:v1'

export function loadBoard(): BoardState {
  try {
    const raw = storeGet(BOARD_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as BoardState
      if (parsed?.sections?.length) {
        const seen = new Set<string>()
        const tasks = (parsed.tasks ?? []).map((t) => {
          let id = t.id
          while (seen.has(id)) id = `${id}-x`
          seen.add(id)
          return id === t.id ? t : { ...t, id }
        })
        return { ...parsed, tasks }
      }
    }
  } catch {
    /* corrupted — use defaults */
  }
  return initialBoard
}

export const initialBoard: BoardState = {
  sections: [
    { id: 'open', title: 'Open', color: 'teal', icon: 'bulb' },
    { id: 'progress', title: 'In Progress', color: 'blue', icon: 'wave' },
    { id: 'done', title: 'Done', color: 'violet', icon: 'check' },
  ],
  tasks: [
    { id: 't1', title: 'Review Q3 roadmap with the team', tag: 'Planning', assignee: 'NR', sectionId: 'open', dueDate: isoIn(0), priority: 'high' },
    { id: 't2', title: 'Set up CI pipeline for the PWA', tag: 'DevOps', assignee: 'NR', sectionId: 'open', dueDate: isoIn(1), priority: 'medium' },
    { id: 't3', title: 'Implement dark mode toggle', tag: 'Design', assignee: 'AM', sectionId: 'progress', dueDate: isoIn(-1), priority: 'high', checklist: [
      { id: 'c1', text: 'Audit color tokens', done: true },
      { id: 'c2', text: 'Wire theme toggle', done: false },
    ] },
    { id: 't4', title: 'Write API documentation', sectionId: 'progress', dueDate: isoIn(4), priority: 'low' },
    { id: 't5', title: 'Draft sprint retrospective notes', sectionId: 'open', dueDate: isoIn(7) },
    { id: 't6', title: 'Book team offsite venue', assignee: 'JT', sectionId: 'done', done: true, dueDate: isoIn(-3) },
    { id: 't7', title: 'Renew design tool licenses', tag: 'Admin', assignee: 'NR', sectionId: 'open', dueDate: isoIn(2), pinId: 'focus', priority: 'high' },
    { id: 't8', title: 'Onboard new contractor', tag: 'People', assignee: 'SA', sectionId: 'open', priority: 'medium', checklist: [
      { id: 'c3', text: 'Send welcome pack', done: false },
      { id: 'c4', text: 'Schedule intro call', done: false },
    ] },
  ],
  pins: [
    { id: 'focus', name: 'Focus', color: '#f59e0b', isFocus: true },
    { id: 'urgent', name: 'Urgent', color: '#e5484d' },
  ],
}
