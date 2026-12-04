# manas_notes_2026 — Manas Notes 2026

Local-first notes/tasks/docs PWA (React 19 + Vite + TypeScript strict) with a
tiny Node file-backed server and optional AI providers.

## Commands

- `npm run dev` — Vite dev server on :5180 (proxies `/api` → :8787)
- `npm run server` / `npm start` — notes server on 127.0.0.1:8787
- `npm run launcher` — PySide6 desktop launcher
- `npm run build` — `tsc -b && vite build` (strict + noUncheckedIndexedAccess)
- `npm run lint` — oxlint
- `npm test` — Vitest (jsdom; `src/test-setup.ts` shims localStorage)
- `npm run test:e2e` — Playwright (`npx playwright install` first; needs
  server + `vite preview`)
- CI: `.github/workflows/ci.yml` runs tsc, oxlint, vitest, build

## Server architecture (server/)

- `index.mjs` — entry, routing dispatch, fs.watch → SSE broadcast
- `auth.mjs` — per-install token (`.server-token`, mode 0600) + loopback origin check
- `http.mjs` — bounded body reader (2 MB → 413), JSON/CORS helpers
- `storage/notes.mjs` — JSON-frontmatter notes, `slug-sha256` filenames,
  atomic tmp+rename writes, `.trash/` recovery, rev conflict detection
- `presence.mjs` — in-memory peers (per-process, single server; documented limitation)
- `events.mjs` — SSE fan-out for `notes-changed`
- `routes/` — notes, presence, events, static handlers
- `ai/` — providers (chat + real streaming: OpenAI/Anthropic/Gemini SSE,
  Ollama NDJSON), service (rate limit 30/min/IP, JSONL usage log →
  `ai-usage.jsonl`, zod-validated structured output with one retry,
  cross-note retrieval injected as `<note>` data)
- `sanitize.mjs` — sanitize-html allowlist (mirrors `src/utils/sanitize.ts`)

## API auth

All `/api/*` except `/api/health` and `/api/token` require the `x-manas-token`
header (client caches it from `GET /api/token`; `?token=` works for SSE).
Bound to 127.0.0.1; cross-origin browser requests are rejected.

## Sync model

- PUT `/api/notes/:id` sends `rev`; server returns **409 + remote note** on
  stale rev. Client (`src/api.ts`) throws `NoteConflictError`; `useNotes`
  serializes saves per note and shows the conflict banner.
- DELETE moves files to `notes/.trash/` — restore via `POST /api/trash/:id/restore`,
  purge via `DELETE /api/trash/:id`.
- Changes push over `GET /api/events` (SSE); client refetches on
  `notes-changed`. 60 s interval is only a fallback.
- Offline writes queue in `meister-sync-queue:v1` and flush via
  `flushRemoteQueue()`; conflicts surface as `note-conflicts` events.

## Client architecture

- `src/hooks/useNotes.ts` — all note state, sync queue, rev tracking, SSE
  conflict detection, CRUD, conflict resolution
- `src/hooks/useBoard.ts` — board state + persistence
- `src/App.tsx` — view routing, panel state, dock wiring only
- `src/services/localStore.ts` — IndexedDB (`meister-store` v1) with sync
  in-memory cache + debounced writes + localStorage fallback/migration;
  hydrated in `main.tsx` before render. All former localStorage keys kept.
- `src/components/board/` — TasksBoard split: TaskCard, ProjectsPanel,
  TaskListView, TaskCalendar
- `src/styles/` — index.css split into section files (base, shell, editor,
  tasks, views, docs-chat, drawer-dock, dock2, ai-page, settings-theme);
  `index.css` only holds ordered `@import`s — keep imports first
- `src/services/wikiLinks.ts` — `[[wiki]]` parse/resolve/backlinks;
  editor linkifies on blur, Links panel shows outgoing/backlinks/tasks
- `src/services/aiEdits.ts` — per-note undo stack for AI-applied diffs
  ("Undo AI edit" in editor ⋯ menu)
- `src/services/ai.ts` — `fetchAIProviders` is cached (60 s TTL, shared
  in-flight); `warmAIProviders()` runs at app start; `loadAIEngine`/
  `saveAIEngine` is the provider+model source of truth (set in Settings);
  `DEFAULT_AI_STYLE` is the full system-prompt template
- AIPanel auto-applies responses (no accept step); "At cursor" button
  inserts at caret via `ai-insert-at-cursor` window event → Editor
- RightDock rail: labeled rows; Assistant shows provider+model sublabels;
  Chat has a bordered card style; More → Settings page (`SettingsView` +
  `dock/SettingsDock.tsx`, staged edits with Cancel/Apply)
- Editor: `/` slash menu, live markdown typing rules, snapshot undo/redo,
  version history diff/restore, `.md` folder import, wiki links
- Tasks: `repeat` recurrence, `sourceNoteId` ↔ note links both ways,
  keyboard reorder (Alt+↑/↓), overdue grouping + notifications,
  ReportsView metrics + CSV

## Testing

- Vitest: `src/utils/markdown.test.ts`, `src/utils/sanitize.test.ts`,
  `src/api.test.ts` (token header, offline queue flush, 409 conflict),
  `server/storage/notes.test.mjs` (round-trip, rev conflict, hashed ids,
  trash/restore, sanitization)
- Playwright smoke: `e2e/smoke.spec.ts` (create → edit → reload → sync)

## Secrets

Launcher stores API keys in the OS keychain (`keyring`, service
`manas-notes-2026`) when available and injects them into spawned processes;
`.env` remains the fallback. `.server-token` and `ai-usage.jsonl` are gitignored.
