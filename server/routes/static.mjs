// Static serving for the production build (dist/).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { json } from '../http.mjs'

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))
const DIST_DIR = path.join(root, 'dist')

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

export function handleStatic(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) {
    return json(req, res, 404, { error: 'dist not built — run npm run build' })
  }
  // Resolve and confine to DIST_DIR — rejects ../ traversal and sibling
  // folders like dist-evil that a naive startsWith(DIST_DIR) would allow.
  const resolvedDist = path.resolve(DIST_DIR)
  let file = path.resolve(resolvedDist, pathname === '/' ? 'index.html' : `.${pathname}`)
  const inside = file === resolvedDist || file.startsWith(resolvedDist + path.sep)
  if (!inside || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(resolvedDist, 'index.html') // SPA fallback
  }
  const ext = path.extname(file)
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}
