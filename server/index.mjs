// Tiny file-backed notes server for the PWA.
// Each note is a Markdown file with frontmatter in NOTES_DIR (default ./notes).
// Also serves the production build (dist/) when present.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleAIAction, handleAIChat, handleAIProviders } from './ai/service.mjs'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = Number(process.env.PORT || 8787)
const NOTES_DIR = path.resolve(process.env.NOTES_DIR || path.join(root, 'notes'))
const DIST_DIR = path.join(root, 'dist')
const PRESENCE_TTL_MS = 15000
const presence = new Map()

function prunePresence() {
  const now = Date.now()
  for (const [id, p] of presence) if (now - p.ts > PRESENCE_TTL_MS) presence.delete(id)
}

function presencePeers(noteId) {
  prunePresence()
  return [...presence.values()].filter((p) => !noteId || p.noteId === noteId)
}

const SEED_NOTES = [
  {
    id: 'impetus',
    title: 'New Page',
    contentHtml: `<h2 class="doc-word">impetus</h2>
<p class="doc-phonetic">/ˈɪmpɪtəs/</p>
<p><strong>Impetus</strong> (pronounced IM-puh-tuhs) is a noun meaning a driving force, encouragement, or incentive that triggers an action or speeds up a process.</p>
<h3>Usage Examples</h3>
<ul><li>"New funding gave fresh impetus to the medical research project."</li></ul>
<h3>Synonyms</h3>
<ul><li>Driving force</li><li>Stimulus</li><li>Incentive</li><li>Momentum</li><li>Impulse</li><li>Catalyst</li></ul>`,
  },
  {
    id: 'maslow',
    title: "Maslow's pyramid",
    contentHtml: `<h2 class="doc-word">Maslow's pyramid</h2>
<p>Maslow's hierarchy of needs is a motivational theory in psychology comprising a five-tier model of human needs.</p>`,
  },
]

fs.mkdirSync(NOTES_DIR, { recursive: true })

// Seed on first run so the folder isn't empty.
if (fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith('.md')).length === 0) {
  for (const n of SEED_NOTES) writeNote(n)
  console.log(`Seeded ${SEED_NOTES.length} notes into ${NOTES_DIR}`)
}

function notePath(id) {
  const safe = String(id).replace(/[^a-zA-Z0-9_-]/g, '_')
  return path.join(NOTES_DIR, `${safe}.md`)
}

function serialize({ id, title, contentHtml, updatedAt, rev }) {
  return `---\nid: ${JSON.stringify(id)}\ntitle: ${JSON.stringify(title)}\nupdatedAt: ${JSON.stringify(updatedAt ?? null)}\nrev: ${JSON.stringify(rev ?? null)}\n---\n${contentHtml}\n`
}

function parseNote(file) {
  const raw = fs.readFileSync(file, 'utf8')
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) return null
  const meta = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) {
      try {
        meta[line.slice(0, i).trim()] = JSON.parse(line.slice(i + 1).trim())
      } catch {
        meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
      }
    }
  }
  return {
    id: meta.id ?? path.basename(file, '.md'),
    title: meta.title ?? path.basename(file, '.md'),
    contentHtml: m[2].replace(/\n$/, ''),
    updatedAt: typeof meta.updatedAt === 'number' ? meta.updatedAt : undefined,
    rev: typeof meta.rev === 'number' ? meta.rev : undefined,
  }
}

function listNotes() {
  return fs
    .readdirSync(NOTES_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseNote(path.join(NOTES_DIR, f)))
    .filter(Boolean)
    .sort((a, b) => a.title.localeCompare(b.title))
}

function writeNote({ id, title, contentHtml }) {
  const file = notePath(id)
  const prev = fs.existsSync(file) ? parseNote(file) : null
  const rev = (prev?.rev ?? 0) + 1
  const updatedAt = Date.now()
  fs.writeFileSync(file, serialize({ id, title, contentHtml, updatedAt, rev }))
  return { id, title, contentHtml, updatedAt, rev }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function json(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  })
  res.end(body)
}

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) {
    json(res, 404, { error: 'dist not built — run npm run build' })
    return
  }
  let file = path.join(DIST_DIR, pathname === '/' ? 'index.html' : pathname)
  if (!file.startsWith(DIST_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(DIST_DIR, 'index.html') // SPA fallback
  }
  const ext = path.extname(file)
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const pathname = decodeURIComponent(url.pathname)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    })
    return res.end()
  }

  try {
    if (pathname === '/api/health') return json(res, 200, { ok: true, dir: NOTES_DIR })

    if (pathname === '/api/presence') {
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req))
        const clientId = typeof body.clientId === 'string' ? body.clientId.slice(0, 120) : ''
        const noteId = typeof body.noteId === 'string' ? body.noteId.slice(0, 200) : ''
        if (!clientId || !noteId) return json(res, 400, { error: 'clientId and noteId are required' })
        presence.set(clientId, {
          clientId,
          noteId,
          label: typeof body.label === 'string' ? body.label.slice(0, 120) : '',
          ts: Date.now(),
        })
        return json(res, 200, { ok: true })
      }
      if (req.method === 'GET') return json(res, 200, { peers: presencePeers(url.searchParams.get('noteId') ?? undefined) })
    }

    if (pathname === '/api/ai/providers' && req.method === 'GET') {
      const result = await handleAIProviders()
      return json(res, result.status, result.body)
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req))
      const result = await handleAIChat(body)
      return json(res, result.status, result.body)
    }

    if (pathname === '/api/ai/action' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req))
      const result = await handleAIAction(body)
      return json(res, result.status, result.body)
    }

    if (pathname === '/api/ai/stream' && req.method === 'POST') {
      const body = JSON.parse(await readBody(req))
      const result = await handleAIChat(body)
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      })
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      if (!result.body?.success) {
        send('error', result.body)
      } else {
        const text = String(result.body.response ?? '')
        const size = Math.max(24, Math.ceil(text.length / 24))
        for (let i = 0; i < text.length; i += size) send('delta', { text: text.slice(i, i + size) })
        send('done', result.body)
      }
      return res.end()
    }

    if (pathname === '/api/notes' && req.method === 'GET') {
      return json(res, 200, listNotes())
    }

    const noteMatch = pathname.match(/^\/api\/notes\/([^/]+)$/)
    if (noteMatch) {
      const id = noteMatch[1]
      if (req.method === 'PUT') {
        const body = JSON.parse(await readBody(req))
        const note = {
          id,
          title: typeof body.title === 'string' ? body.title : id,
          contentHtml: typeof body.contentHtml === 'string' ? body.contentHtml : '',
        }
        const saved = writeNote(note)
        return json(res, 200, saved)
      }
      if (req.method === 'DELETE') {
        fs.rmSync(notePath(id), { force: true })
        return json(res, 200, { deleted: id })
      }
    }

    if (pathname.startsWith('/api/')) return json(res, 404, { error: 'not found' })

    if (req.method === 'GET') return serveStatic(req, res, pathname)
    json(res, 405, { error: 'method not allowed' })
  } catch (err) {
    json(res, 500, { error: String(err?.message || err) })
  }
})

server.listen(PORT, () => {
  console.log(`Notes server → http://localhost:${PORT}`)
  console.log(`Notes folder → ${NOTES_DIR}`)
  if (fs.existsSync(DIST_DIR)) console.log(`Serving build  → ${DIST_DIR}`)
})
