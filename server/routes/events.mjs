// GET /api/events — Server-Sent Events stream for note-change notifications.
import { subscribe } from '../events.mjs'

export function handleEvents(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    // Keep-alive ping so proxies/browsers don't drop the stream.
  })
  res.write('event: hello\ndata: {}\n\n')
  subscribe(res)
  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n')
    } catch {
      clearInterval(ping)
    }
  }, 25000)
  req.on('close', () => clearInterval(ping))
}
