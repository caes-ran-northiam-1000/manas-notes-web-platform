# Manas Notes 2026

Local-first React + TypeScript + Vite PWA for notes, tasks, documents, chat, reports, mind maps, agenda, trash, and an AI assistant backed by OpenAI / Anthropic / Gemini / Ollama.

## Commands

```bash
npm run dev        # frontend on http://localhost:5180
npm run server     # notes API + file sync on http://localhost:8787
npm run launcher   # desktop launcher for keys + services
npm run build      # production build
npm run lint       # oxlint
```

AI credentials are stored server-side in `.env` (see `.env.example`). Internal browser storage keys are intentionally unchanged so existing workspace data is preserved.
