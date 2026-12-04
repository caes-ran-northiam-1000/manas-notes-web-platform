export interface Note {
  id: string
  title: string
  icon?: 'page' | 'mask'
  contentHtml: string
  pinned?: boolean
  updatedAt?: number
  rev?: number
  /** Per-note instructions appended to the AI system prompt for this note. */
  instructions?: string
  trashed?: boolean
  trashedAt?: number
}

export const IMPETUS_HTML = `
<h2 class="doc-word">impetus</h2>
<p class="doc-phonetic">/ˈɪmpɪtəs/</p>
<p><strong>Impetus</strong> (pronounced IM-puh-tuhs) is a noun meaning a driving force, encouragement, or incentive that triggers an action or speeds up a process. It can also refer to the physical force or momentum that sets something in motion.</p>
<h3>Usage Examples</h3>
<ul>
  <li>"New funding gave fresh impetus to the medical research project."</li>
  <li>"Rising travel costs were the main impetus behind our decision to work remotely."</li>
  <li>"The initial push gave the swing enough impetus to reach the top."</li>
</ul>
<h3>Synonyms</h3>
<ul>
  <li>Driving force</li>
  <li>Stimulus</li>
  <li>Incentive</li>
  <li>Momentum</li>
  <li>Impulse</li>
  <li>Catalyst</li>
</ul>
<p class="doc-footnote">For more definitions and corpus examples, see the Cambridge Dictionary, Merriam-Webster, or Oxford Learner's Dictionaries.</p>
`

export const MASLOW_HTML = `
<h2 class="doc-word">Maslow's pyramid</h2>
<p class="doc-phonetic">motivation hierarchy</p>
<p>Maslow's hierarchy of needs is a motivational theory in psychology comprising a five-tier model of human needs, often depicted as a pyramid. Needs lower down must be satisfied before individuals can attend to higher-level needs.</p>
<h3>The five levels</h3>
<ul>
  <li><strong>Physiological</strong> — food, water, warmth, rest</li>
  <li><strong>Safety</strong> — security, stability, freedom from fear</li>
  <li><strong>Love / belonging</strong> — friendship, intimacy, family</li>
  <li><strong>Esteem</strong> — respect, recognition, confidence</li>
  <li><strong>Self-actualization</strong> — achieving one's full potential</li>
</ul>
<h3>Usage Examples</h3>
<ul>
  <li>"The app covers every level of Maslow's pyramid, from basic utility to creative fulfillment."</li>
  <li>"Designers use the hierarchy to prioritise features that satisfy foundational needs first."</li>
</ul>
`

export const initialNotes: Note[] = [
  { id: 'impetus', title: 'New Page', icon: 'page', contentHtml: IMPETUS_HTML },
  { id: 'maslow', title: "Maslow's pyramid", icon: 'page', contentHtml: MASLOW_HTML },
]

export interface NoteTemplate {
  id: string
  label: string
  title: string
  contentHtml: string
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'blank',
    label: 'Blank page',
    title: 'New Page',
    contentHtml: '<p><br></p>',
  },
  {
    id: 'meeting',
    label: 'Meeting notes',
    title: 'Meeting notes',
    contentHtml:
      '<h2>Meeting notes</h2><p><strong>Date:</strong> <em>{{date}}</em></p><p><strong>Attendees:</strong></p><ul><li></li></ul><h3>Agenda</h3><ol><li></li></ol><h3>Notes</h3><ul><li></li></ul><h3>Action items</h3><ul><li><strong>Owner:</strong> — <em>Due:</em></li></ul>',
  },
  {
    id: 'journal',
    label: 'Journal',
    title: 'Journal',
    contentHtml:
      '<h2>Journal — {{date}}</h2><p><strong>Gratitude:</strong></p><ul><li></li></ul><p><strong>Wins today:</strong></p><ul><li></li></ul><p><strong>Lessons:</strong></p><ul><li></li></ul>',
  },
  {
    id: 'weekly',
    label: 'Weekly review',
    title: 'Weekly review',
    contentHtml:
      '<h2>Weekly review</h2><h3>This week</h3><ul><li>What went well?</li><li>What was hard?</li></ul><h3>Next week</h3><ul><li>Top 3 priorities:</li></ul><h3>Notes</h3><p><br></p>',
  },
]
