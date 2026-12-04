// /api/notes* and /api/trash* routes.
import { HttpError, readJson, json } from '../http.mjs'
import {
  listNotes,
  readNote,
  writeNote,
  trashNote,
  listTrashedNotes,
  restoreNote,
  destroyTrashedNote,
  NOTES_DIR,
} from '../storage/notes.mjs'
import { broadcast } from '../events.mjs'

const changed = (what) => broadcast('notes-changed', { what })

// Match against the still-percent-encoded pathname so ids containing '/'
// (sent as %2F) route correctly; decode only the captured id segment.
export async function handleNotes(req, res, url) {
  const pathname = url.pathname
  if (pathname === '/api/notes' && req.method === 'GET') {
    return json(req, res, 200, listNotes())
  }

  if (pathname === '/api/trash' && req.method === 'GET') {
    return json(req, res, 200, listTrashedNotes())
  }

  const trashRestore = pathname.match(/^\/api\/trash\/(.+)\/restore$/)
  if (trashRestore && req.method === 'POST') {
    const id = decodeURIComponent(trashRestore[1])
    const note = restoreNote(id)
    if (!note) throw new HttpError(404, 'Trashed note not found.')
    changed('restore')
    return json(req, res, 200, note)
  }

  const trashDelete = pathname.match(/^\/api\/trash\/(.+)$/)
  if (trashDelete && req.method === 'DELETE') {
    const id = decodeURIComponent(trashDelete[1])
    if (!destroyTrashedNote(id)) throw new HttpError(404, 'Trashed note not found.')
    changed('purge')
    return json(req, res, 200, { deleted: id })
  }

  const noteMatch = pathname.match(/^\/api\/notes\/(.+)$/)
  if (!noteMatch) return false
  const id = decodeURIComponent(noteMatch[1])

  if (req.method === 'GET') {
    const note = readNote(id)
    if (!note) throw new HttpError(404, 'Note not found.')
    return json(req, res, 200, note)
  }

  if (req.method === 'PUT') {
    const body = await readJson(req)
    const result = writeNote(
      {
        id,
        title: body.title,
        contentHtml: body.contentHtml,
        pinned: body.pinned,
        icon: body.icon,
        instructions: body.instructions,
      },
      { expectedRev: typeof body.rev === 'number' ? body.rev : undefined },
    )
    if (result.conflict) {
      return json(req, res, 409, {
        error: 'Revision conflict — remote note is newer.',
        note: result.note,
      })
    }
    changed('save')
    return json(req, res, 200, result.note)
  }

  if (req.method === 'DELETE') {
    const trashed = trashNote(id)
    if (!trashed) throw new HttpError(404, 'Note not found.')
    changed('trash')
    return json(req, res, 200, { deleted: id, trashed: true })
  }

  return json(req, res, 405, { error: 'method not allowed' })
}

export { NOTES_DIR }
