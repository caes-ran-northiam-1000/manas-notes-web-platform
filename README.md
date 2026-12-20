# Manas Notes 2026

Local-first React + TypeScript + Vite PWA for notes, tasks, documents, chat, reports, mind maps, agenda, trash, and an AI assistant backed by OpenAI / Anthropic / Gemini / Ollama.

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Quick Start](#quick-start)
- [Commands](#commands)
- [Configuration](#configuration)
- [Server Architecture](#server-architecture)
- [Client Architecture](#client-architecture)
- [API Authentication](#api-authentication)
- [Sync Model](#sync-model)
- [AI Integration](#ai-integration)
- [Testing](#testing)
- [Project Structure](#project-structure)
- [Secrets](#secrets)
- [License](#license)
- [Contributing](#contributing)

## Overview

Manas Notes 2026 is a local-first Progressive Web Application (PWA) built with React 19, Vite, and TypeScript. It features a tiny Node file-backed server for data persistence and optional AI provider integration. The application is designed to work entirely locally with optional cloud AI capabilities.

### Key Characteristics

- **Local-first**: All data stored locally on the file system
- **PWA**: Progressive Web App with offline capabilities
- **React 19 + TypeScript**: Modern frontend stack with strict typing
- **Tiny Node server**: File-backed server for persistence and sync
- **AI Providers**: Optional integration with OpenAI, Anthropic, Gemini, Ollama
- **Real-time sync**: SSE-based real-time updates

## Features

### Core Features

- **Notes**: Markdown notes with wiki links, backlinks, and version history
- **Tasks**: Task board with projects, calendar view, and recurrence
- **Documents**: Document management with rich editing
- **Chat**: AI assistant with conversation history
- **Reports**: Metrics and CSV export
- **Mind Maps**: Visual mind mapping
- **Agenda**: Planning and scheduling
- **Trash**: Soft delete with recovery

### AI Integration

- **Multiple Providers**: OpenAI, Anthropic, Gemini, Ollama
- **Real Streaming**: SSE-based streaming responses
- **Structured Output**: Zod-validated structured output with retry
- **Cross-note Retrieval**: Injects related notes as context
- **Rate Limiting**: 30 requests/minute per IP
- **Usage Logging**: JSONL usage log

### Editor Features

- **Markdown**: Live markdown with slash commands
- **Wiki Links**: `[[wiki]]` parsing and resolution
- **Backlinks**: Automatic backlink detection
- **Version History**: Diff and restore functionality
- **Import/Export**: `.md` folder import

## Quick Start

### Install Dependencies

```bash
npm install
```

### Start Development

```bash
# Terminal 1: Start the notes server
npm run server

# Terminal 2: Start the frontend dev server
npm run dev
```

The frontend runs on http://localhost:5180 (proxies `/api` → :8787).
The notes server runs on http://localhost:8787.

### Desktop Launcher

```bash
npm run launcher
```

Launches a PySide6 desktop launcher for key management and services.

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Vite dev server on :5180 (proxies `/api` → :8787) |
| `npm run server` / `npm start` | Notes API + file sync on 127.0.0.1:8787 |
| `npm run launcher` | PySide6 desktop launcher for keys + services |
| `npm run build` | `tsc -b && vite build` (strict + noUncheckedIndexedAccess) |
| `npm run lint` | oxlint |
| `npm test` | Vitest (jsdom; `src/test-setup.ts` shims localStorage) |
| `npm run test:e2e` | Playwright (`npx playwright install` first; needs server + `vite preview`) |

### CI

`.github/workflows/ci.yml` runs tsc, oxlint, vitest, build.

## Configuration

### Environment Variables

AI credentials are stored server-side in `.env` (see `.env.example`):

```env
OPENAI_API_KEY=your_openai_key
ANTHROPIC_API_KEY=your_anthropic_key
GEMINI_API_KEY=your_gemini_key
```

Internal browser storage keys are intentionally unchanged so existing workspace data is preserved.

### Server Token

The server uses a per-install token stored in `.server-token` (mode 0600) for authentication.

## Server Architecture

### Entry Point

- `server/index.mjs` — Entry, routing dispatch, fs.watch → SSE broadcast

### Core Modules

| Module | Purpose |
|--------|---------|
| `server/auth.mjs` | Per-install token + loopback origin check |
| `server/http.mjs` | Bounded body reader (2 MB → 413), JSON/CORS helpers |
| `server/storage/notes.mjs` | JSON-frontmatter notes, atomic writes, trash recovery, rev conflict |
| `server/presence.mjs` | In-memory peers (per-process, single server) |
| `server/events.mjs` | SSE fan-out for `notes-changed` |
| `server/routes/` | Notes, presence, events, static handlers |
| `server/ai/` | AI providers (OpenAI/Anthropic/Gemini SSE, Ollama NDJSON) |
| `server/sanitize.mjs` | sanitize-html allowlist |

### Storage

- **Format**: JSON-frontmatter notes
- **Filenames**: `slug-sha256` hashed filenames
- **Writes**: Atomic tmp+rename writes
- **Trash**: `.trash/` directory for recovery
- **Conflict Detection**: Revision-based conflict detection

## Client Architecture

### Hooks

| Hook | Purpose |
|------|---------|
| `src/hooks/useNotes.ts` | Note state, sync queue, rev tracking, SSE conflict detection, CRUD |
| `src/hooks/useBoard.ts` | Board state + persistence |

### Components

- `src/App.tsx` — View routing, panel state, dock wiring only
- `src/components/board/` — TasksBoard split: TaskCard, ProjectsPanel, TaskListView, TaskCalendar
- `src/styles/` — CSS split into section files (base, shell, editor, tasks, views, docs-chat, drawer-dock, dock2, ai-page, settings-theme)

### Services

| Service | Purpose |
|---------|---------|
| `src/services/localStore.ts` | IndexedDB (`meister-store` v1) with sync cache + debounced writes |
| `src/services/wikiLinks.ts` | `[[wiki]]` parse/resolve/backlinks |
| `src/services/aiEdits.ts` | Per-note undo stack for AI-applied diffs |
| `src/services/ai.ts` | Provider management, model configuration, warm-up |

### AI Service

- `fetchAIProviders`: Cached (60 s TTL, shared in-flight)
- `warmAIProviders`: Runs at app start
- `loadAIEngine`/`saveAIEngine`: Provider+model source of truth
- `DEFAULT_AI_STYLE`: Full system-prompt template
- Auto-applies responses (no accept step)
- "At cursor" button inserts at caret via `ai-insert-at-cursor` window event

### UI Components

- **RightDock rail**: Labeled rows with provider+model sublabels
- **Assistant**: Bordered card style
- **More → Settings**: Settings page (`SettingsView` + `dock/SettingsDock.tsx`)
- **Editor**: `/` slash menu, live markdown typing rules, snapshot undo/redo, version history diff/restore
- **Tasks**: Recurrence, sourceNoteId ↔ note links, keyboard reorder (Alt+↑/↓), overdue grouping + notifications, ReportsView metrics + CSV

## API Authentication

All `/api/*` except `/api/health` and `/api/token` require the `x-manas-token` header:
- Client caches token from `GET /api/token`
- `?token=` works for SSE
- Bound to 127.0.0.1
- Cross-origin browser requests are rejected

## Sync Model

### Conflict Resolution

- PUT `/api/notes/:id` sends `rev`
- Server returns **409 + remote note** on stale rev
- Client (`src/api.ts`) throws `NoteConflictError`
- `useNotes` serializes saves per note and shows conflict banner

### Delete/Restore

- DELETE moves files to `notes/.trash/`
- Restore via `POST /api/trash/:id/restore`
- Purge via `DELETE /api/trash/:id`

### Real-time Updates

- Changes push over `GET /api/events` (SSE)
- Client refetches on `notes-changed`
- 60 s interval is only a fallback

### Offline Queue

- Offline writes queue in `meister-sync-queue:v1`
- Flush via `flushRemoteQueue()`
- Conflicts surface as `note-conflicts` events

## AI Integration

### Providers

- **OpenAI**: SSE streaming with chat completions
- **Anthropic**: SSE streaming with messages API
- **Gemini**: SSE streaming with generate content
- **Ollama**: NDJSON streaming

### Features

- **Rate Limiting**: 30 requests/minute per IP
- **Usage Logging**: JSONL log → `ai-usage.jsonl`
- **Structured Output**: Zod-validated with one retry
- **Cross-note Retrieval**: Injects related notes as `<note>` data
- **Service**: Centralized AI service for all providers

## Testing

### Unit Tests (Vitest)

- `src/utils/markdown.test.ts`
- `src/utils/sanitize.test.ts`
- `src/api.test.ts` (token header, offline queue flush, 409 conflict)
- `server/storage/notes.test.mjs` (round-trip, rev conflict, hashed ids, trash/restore, sanitization)

### E2E Tests (Playwright)

- `e2e/smoke.spec.ts` (create → edit → reload → sync)

```bash
# Install Playwright browsers first
npx playwright install

# Run E2E tests (needs server + vite preview)
npm run test:e2e
```

## Project Structure

```
manas_notes_web_platform/
├── server/                    # Node.js backend
│   ├── index.mjs             # Entry point
│   ├── auth.mjs              # Authentication
│   ├── http.mjs              # HTTP helpers
│   ├── storage/              # Storage layer
│   ├── ai/                   # AI providers
│   ├── routes/               # API routes
│   └── sanitize.mjs          # HTML sanitization
├── src/                      # React frontend
│   ├── hooks/                # React hooks
│   ├── components/           # UI components
│   ├── services/             # Client services
│   ├── styles/               # CSS modules
│   └── App.tsx               # Main app
├── tests/                    # Test files
├── e2e/                      # E2E tests
├── public/                   # Static assets
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## Secrets

### API Keys

Launcher stores API keys in the OS keychain (`keyring`, service `manas-notes-2026`) when available and injects them into spawned processes. `.env` remains the fallback.

### Server Token

`.server-token` and `ai-usage.jsonl` are gitignored.

## License

[Add license information here]

## Contributing

Contributions are welcome! Please follow these guidelines:

### Getting Started

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes
4. Run `npm run lint` and `npm test`
5. Commit your changes (`git commit -m 'Add amazing feature'`)
6. Push to the branch (`git push origin feature/amazing-feature`)
7. Open a Pull Request

### Code Style

- TypeScript strict mode enabled
- Follow existing code patterns
- Use type hints
- Update documentation as needed

### Testing

Run tests before submitting:

```bash
npm run lint
npm test
npm run build
```

### Issues

- Search existing issues before creating a new one
- Provide clear steps to reproduce bugs
- Include environment details (Node version, OS, browser)
