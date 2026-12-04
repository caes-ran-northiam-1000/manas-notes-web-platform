// SSE fan-out for note-change notifications. The notes storage layer calls
// broadcast() after every mutation; connected clients refetch instead of
// polling.
const subscribers = new Set()

export function subscribe(res) {
  subscribers.add(res)
  res.on('close', () => subscribers.delete(res))
}

export function broadcast(event, data = {}) {
  if (!subscribers.size) return
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const res of subscribers) {
    try {
      res.write(payload)
    } catch {
      subscribers.delete(res)
    }
  }
}
