import { describe, it, expect, vi, beforeEach } from 'vitest'

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const TOKEN = 'test-token'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function freshApi() {
  vi.resetModules()
  return await import('./api')
}

describe('api sync queue', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
  })

  it('sends the auth token header on API calls', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url)
      if (u.includes('/api/token')) return jsonResponse({ token: TOKEN })
      return jsonResponse([])
    })
    const api = await freshApi()
    await api.fetchNotes()
    const noteCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/notes'))
    const headers = new Headers((noteCall?.[1] as RequestInit)?.headers)
    expect(headers.get('x-manas-token')).toBe(TOKEN)
  })

  it('queues offline saves and flushes them once the server is back', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url)
      if (u.includes('/api/token')) return jsonResponse({ token: TOKEN })
      return jsonResponse({ error: 'offline' }, 500)
    })
    const api = await freshApi()
    const note = { id: 'n1', title: 'T', contentHtml: '<p>x</p>' }

    // Simulate a failed save -> queued (same path useNotes takes offline).
    await api.saveNoteRemote(note).catch(() => {})
    api.queueRemoteSave(note)

    // Server comes back: flush applies the queued save via PUT.
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const u = String(url)
      if (u.includes('/api/token')) return jsonResponse({ token: TOKEN })
      if (u.includes('/api/notes/n1') && init?.method === 'PUT') {
        return jsonResponse({ ...note, rev: 1 })
      }
      return jsonResponse({ error: 'nope' }, 500)
    })
    const flushed = await api.flushRemoteQueue()
    expect(flushed).toBeGreaterThan(0)
    const putCall = fetchMock.mock.calls.find(
      (c) => String(c[0]).includes('/api/notes/n1') && (c[1] as RequestInit)?.method === 'PUT',
    )
    expect(putCall).toBeTruthy()
    // Second flush has nothing left.
    expect(await api.flushRemoteQueue()).toBe(0)
  })

  it('surfaces 409 conflicts as NoteConflictError with the remote note', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url)
      if (u.includes('/api/token')) return jsonResponse({ token: TOKEN })
      if (u.includes('/api/notes/n1')) {
        return jsonResponse({ note: { id: 'n1', title: 'remote', contentHtml: '<p>r</p>', rev: 5 } }, 409)
      }
      return jsonResponse([])
    })
    const api = await freshApi()
    const err = await api.saveNoteRemote({ id: 'n1', title: 'l', contentHtml: '<p>l</p>', rev: 3 }).catch((e) => e)
    expect(err).toBeInstanceOf(api.NoteConflictError)
    expect((err as InstanceType<typeof api.NoteConflictError>).remote.rev).toBe(5)
  })
})
