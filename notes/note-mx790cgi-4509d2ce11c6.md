---
id: "note-mx790cgi"
title: "New Page"
updatedAt: 1796283825812
rev: 2
---
<p><br></p><meta charset="utf-8"><p dir="ltr">I read the web app (React/Vite), the Node server, the AI layer, the launcher and the Python <code dir="ltr">meis_shell_v4</code> vendor folder, but I haven't run the app or built it. The suggestions are in rough priority order within each group, and each one names the file it touches.</p>
<h3 dir="ltr" aria-level="4">Correctness and data safety (fix first)</h3>
<ol dir="ltr">
<li><strong>Server drops fields.</strong> <code dir="ltr">PUT /api/notes/:id</code> in <code dir="ltr">server/index.mjs</code> ignores <code dir="ltr">pinned</code> and <code dir="ltr">icon</code>, and <code dir="ltr">serialize()</code> never writes them. Pins and icons are lost on every file sync. Persist them in the frontmatter.</li>
<li><strong>Revision numbers aren't checked.</strong> The server always sets <code dir="ltr">rev = prev.rev + 1</code> and ignores the client's <code dir="ltr">rev</code>. Two devices overwrite each other silently, even though <code dir="ltr">App.tsx</code> already has conflict UI. Return <code dir="ltr">409</code> with the remote note when the incoming <code dir="ltr">rev</code> is stale (optimistic concurrency).</li>
<li><strong>A malformed URL can crash the server.</strong> <code dir="ltr">decodeURIComponent(url.pathname)</code> runs before the <code dir="ltr">try</code> block in the request handler, so a bad <code dir="ltr">%</code> sequence throws outside it. Move it inside.</li>
<li><strong>Request bodies have no size limit.</strong> <code dir="ltr">readBody</code> buffers without a cap. Add a limit (for example 2 MB for notes) and return <code dir="ltr">413</code>.</li>
<li><strong>Writes aren't atomic.</strong> <code dir="ltr">writeFileSync</code> can leave a half-written note if the process dies. Write to <code dir="ltr">.tmp</code> and <code dir="ltr">rename</code>.</li>
<li><strong>Note IDs can collide.</strong> <code dir="ltr">notePath</code> turns every unsafe character into <code dir="ltr">_</code>, so <code dir="ltr">a/b</code> and <code dir="ltr">a_b</code> map to the same file. Use an encoded or hashed filename and keep the real ID in the frontmatter.</li>
<li><strong>Static serving check is weak.</strong> <code dir="ltr">file.startsWith(DIST_DIR)</code> also matches sibling folders like <code dir="ltr">dist-evil</code>. Compare against <code dir="ltr">DIST_DIR + path.sep</code>.</li>
<li><strong>Frontmatter parsing is fragile.</strong> The hand-rolled parser in <code dir="ltr">parseNote</code> breaks on multi-line values and has no schema. Use a small YAML or JSON frontmatter reader.</li>
<li><strong>No HTML sanitizing.</strong> Note HTML goes in through <code dir="ltr">innerHTML</code> (<code dir="ltr">Editor.tsx</code>, <code dir="ltr">DocsPanel.tsx</code>) and AI Markdown through <code dir="ltr">dangerouslySetInnerHTML</code> (<code dir="ltr">AIPanel.tsx</code>). Pasted or synced content could contain scripts or event handlers. Add DOMPurify with an allowlist on load, paste, AI insert and server read.</li>
<li><strong>Trashed notes aren't deleted safely.</strong> <code dir="ltr">DELETE</code> calls <code dir="ltr">fs.rmSync</code> straight away. Move files to <code dir="ltr">notes/.trash/</code> first, so the Trash view is backed by recoverable files.</li>
</ol>
<h3 dir="ltr" aria-level="4">Server and security</h3>
<ol dir="ltr" start="11">
<li><strong>CORS and auth are wide open.</strong> <code dir="ltr">Access-Control-Allow-Origin: *</code> plus unauthenticated <code dir="ltr">/api/ai/*</code> means any page you visit could spend your API keys. Bind to <code dir="ltr">127.0.0.1</code>, restrict the origin to your own, and add a random per-install token header.</li>
<li><strong>AI streaming is simulated.</strong> <code dir="ltr">/api/ai/stream</code> waits for the whole reply, then slices it into chunks. Use each provider's real streaming (SSE from OpenAI and Anthropic, NDJSON from Ollama) and pipe it through. Add an <code dir="ltr">AbortController</code> so Stop really cancels.</li>
<li><strong>No rate limit or usage tracking on AI calls.</strong> Add a per-minute cap and log tokens and cost per provider so a runaway loop can't burn your credits.</li>
<li><strong>Split <code dir="ltr">server/index.mjs</code>.</strong> It mixes routing, storage, presence and static serving. Move them into <code dir="ltr">routes/</code>, <code dir="ltr">storage/notes.mjs</code> and <code dir="ltr">presence.mjs</code>. Then add a file watcher (<code dir="ltr">fs.watch</code>) and push changes over SSE instead of the 15-second polling in <code dir="ltr">App.tsx</code>.</li>
<li><strong>Presence is in memory and per-process.</strong> It resets on restart and only supports one server. That's fine for local use. Document it, or give peers a name and color so the presence UI is more useful.</li>
</ol>
<h3 dir="ltr" aria-level="4">AI features</h3>
<ol dir="ltr" start="16">
<li><strong>Refresh the default model lists.</strong> <code dir="ltr">.env.example</code> and <code dir="ltr">config.mjs</code> still list <code dir="ltr">claude-3-5-*</code> and <code dir="ltr">gpt-4o</code>. The live <code dir="ltr">list*Models</code> calls help, but the fallbacks shown when offline should match current models.</li>
<li><strong>Use structured output instead of parsing text.</strong> <code dir="ltr">extractJson</code> regex-hunts for JSON. Use JSON mode or tool use per provider, validate with a schema (zod), and retry once on failure.</li>
<li><strong>Give AI edits a visible diff and undo.</strong> <code dir="ltr">AIPanel</code> already has a pending-diff view. Extend it to every action, record each AI edit as a <code dir="ltr">NoteOp</code>, and add "undo last AI edit".</li>
<li><strong>Retrieval across notes.</strong> The model only sees the current note (<code dir="ltr">cleanContext</code>, 50k characters). Add a local search index (MiniSearch or SQLite FTS5) and let chat cite "from your notes" with clickable links.</li>
<li><strong>Per-note and per-workspace instructions.</strong> Let a note carry its own system prompt (tone, language, rules). Keep the safe "no claims of actions" rule in the base prompt.</li>
<li><strong>Make <code dir="ltr">verify</code> and <code dir="ltr">critique</code> produce inline comments.</strong> They already return quotes and suggestions. Anchor each result to the exact text range and store it through <code dir="ltr">noteComments.ts</code>.</li>
<li><strong>Prompt-injection guard for pasted content.</strong> Notes may contain text that tells the model to do things. Wrap context in clear delimiters and tell the model to treat it as data.</li>
</ol>
<h3 dir="ltr" aria-level="4">Editor</h3>
<ol dir="ltr" start="23">
<li><strong>Replace <code dir="ltr">document.execCommand</code>.</strong> It's deprecated and behaves differently across browsers. It's used in <code dir="ltr">Toolbar.tsx</code> and <code dir="ltr">Editor.tsx</code>. Moving to TipTap or ProseMirror would also give you real undo/redo (your wired buttons currently depend on the browser's), slash commands, tables, and a path to CRDT sync.</li>
<li><strong>Slash menu and Markdown shortcuts.</strong> <code dir="ltr">markdown.ts</code> already detects Markdown on paste. Add live typing rules (<code dir="ltr">##</code>, <code dir="ltr">- [ ]</code>, <code dir="ltr">&gt;</code>, triple backticks) and a <code dir="ltr">/</code> command palette for blocks.</li>
<li><strong>Backlinks and <code dir="ltr">[[wiki links]]</code>.</strong> Notes, tasks and docs already live together. A link graph would make <code dir="ltr">MindMapView</code> show real relations instead of a static map.</li>
<li><strong>Version history UI.</strong> <code dir="ltr">noteVersions.ts</code> keeps 60 snapshots in <code dir="ltr">localStorage</code>. Add a side-by-side diff and "restore this version", and move storage to IndexedDB so large notes don't hit the 5 MB quota.</li>
<li><strong>Export and import.</strong> Add Markdown, PDF and zip export, and import from folders of <code dir="ltr">.md</code> files. Convert HTML to real Markdown on the way out, since the server files currently hold HTML under a <code dir="ltr">.md</code> name.</li>
</ol>
<h3 dir="ltr" aria-level="4">Tasks, agenda and views</h3>
<ol dir="ltr" start="28">
<li><strong>Recurring tasks and reminders.</strong> <code dir="ltr">TaskItem</code> has only <code dir="ltr">dueDate</code>. Add <code dir="ltr">repeat</code> rules, browser notifications for due items, and an overdue section in <code dir="ltr">AgendaView</code>.</li>
<li><strong>Drag and drop on the board.</strong> Add keyboard-accessible reordering in <code dir="ltr">TasksBoard.tsx</code> (667 lines). Splitting that file into column, card and filter components will make it easier to maintain.</li>
<li><strong>Real reports.</strong> <code dir="ltr">ReportsView</code> could show completion trends from <code dir="ltr">doneAt</code> and <code dir="ltr">createdAt</code>: velocity, cycle time, overdue rate, and time per project, with date-range filters and CSV export.</li>
<li><strong>Link tasks and notes both ways.</strong> <code dir="ltr">extract_tasks</code> creates tasks from a note. Store the source note ID on each task, so a task opens its note and a note shows its tasks.</li>
</ol>
<h3 dir="ltr" aria-level="4">Storage, sync and architecture</h3>
<ol dir="ltr" start="32">
<li><strong>Move off <code dir="ltr">localStorage</code>.</strong> Notes, board, versions, ops and comments all share the roughly 5 MB limit. Use IndexedDB (Dexie or idb) with a single versioned schema and migrations.</li>
<li><strong>Split <code dir="ltr">App.tsx</code> state.</strong> It holds about 15 pieces of state in one component. Extract <code dir="ltr">useNotes</code>, <code dir="ltr">useSync</code> and <code dir="ltr">useBoard</code> hooks or a small store (Zustand), which also makes the sync logic testable.</li>
<li><strong>Make the op log real.</strong> <code dir="ltr">noteOps.ts</code> records ops but nothing replays them. Either merge with a CRDT (Yjs, with a WebSocket provider on the server) or remove it to avoid confusion.</li>
<li><strong>Move 4,226 lines of <code dir="ltr">index.css</code> into pieces.</strong> Split by component or use CSS modules, and drive theme values from the design tokens. Only 12 <code dir="ltr">@media</code> rules cover a lot of surface, so mobile layouts deserve a check.</li>
</ol>
<h3 dir="ltr" aria-level="4">Quality and tooling</h3>
<ol dir="ltr" start="36">
<li><strong>Add tests.</strong> There are none. Start with Vitest for <code dir="ltr">markdown.ts</code>, <code dir="ltr">normalizeEditorHtml</code>, the sync queue in <code dir="ltr">api.ts</code> and the server's <code dir="ltr">parseNote</code>/<code dir="ltr">serialize</code> round trip. Then add a Playwright smoke test (create note, edit, reload, sync).</li>
<li><strong>Tighten TypeScript and lint.</strong> Check <code dir="ltr">tsconfig.app.json</code> for <code dir="ltr">strict</code>, <code dir="ltr">noUncheckedIndexedAccess</code>, and unused-code flags. Add an <code dir="ltr">oxlint</code> CI step plus <code dir="ltr">tsc -b</code>. Several <code dir="ltr">catch { /* ignore */ }</code> blocks hide real failures, so route them through a small logger.</li>
<li><strong>Accessibility pass.</strong> Add roles, labels and focus rings for the rail, drawers and dock. Add reduced-motion handling and keyboard shortcuts for toggling panels (<code dir="ltr">QuickSwitch</code> is a good base).</li>
</ol>
<h3 dir="ltr" aria-level="4">Desktop shell and launcher</h3>
<ol dir="ltr" start="39">
<li><strong>Make the launcher cross-platform.</strong> <code dir="ltr">launcher.py</code> uses <code dir="ltr">lsof</code> to free ports, which doesn't exist on Windows. Use <code dir="ltr">psutil</code> or try-connect. Also stop reading and writing keys in plain <code dir="ltr">.env</code>: <code dir="ltr">vendor/meis_shell_v4/core/secrets.py</code> exists, so store keys in the OS keychain (<code dir="ltr">keyring</code>) and have the server read them from there. Show child process logs in the launcher.</li>
<li><strong>Connect the PySide shell to the real app.</strong> <code dir="ltr">vendor/meis_shell_v4</code> (about 15k lines) has a command palette, theme editor, tray, plugins and profiles. Embed the web app in a <code dir="ltr">QWebEngineView</code> as the main page, expose a bridge (<code dir="ltr">QWebChannel</code>) so the palette can drive notes and tasks, and share the theme tokens between <code dir="ltr">core/tokens.py</code> and the CSS variables so both look the same. Remove the committed <code dir="ltr">__pycache__</code> folders and add them to <code dir="ltr">.gitignore</code>.</li></ol>
