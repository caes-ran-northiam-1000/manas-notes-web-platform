// Tiny logger — replaces silent `catch { /* ignore */ }` blocks so failures
// are visible in devtools without noisy production logging.

const isDev = typeof import.meta !== 'undefined' && (import.meta as { env?: { DEV?: boolean } }).env?.DEV

type Level = 'debug' | 'warn' | 'error'

function log(level: Level, scope: string, msg: string, err?: unknown) {
  if (level === 'debug' && !isDev) return
  const args: unknown[] = [`[${scope}]`, msg]
  if (err !== undefined) args.push(err)
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.debug
  fn(...args)
}

export const logger = {
  debug: (scope: string, msg: string, err?: unknown) => log('debug', scope, msg, err),
  warn: (scope: string, msg: string, err?: unknown) => log('warn', scope, msg, err),
  error: (scope: string, msg: string, err?: unknown) => log('error', scope, msg, err),
}
