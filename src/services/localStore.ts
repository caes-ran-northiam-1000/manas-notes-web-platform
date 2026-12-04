// IndexedDB-backed key/value store with a synchronous in-memory cache.
//
// Services keep their synchronous get/set API: `storeInit()` hydrates the
// cache from IndexedDB once at startup (call it from main.tsx before render),
// `storeGet`/`storeSet` read/write the cache and persist to IDB in the
// background. localStorage remains a fallback for keys not yet migrated and
// for environments without IndexedDB.
//
// DB: 'meister-store' v1, object store 'kv' (key -> string).

const DB_NAME = 'meister-store'
const STORE = 'kv'
const cache = new Map<string, string>()
let dbPromise: Promise<IDBDatabase | null> | null = null
const pendingWrites = new Map<string, ReturnType<typeof setTimeout>>()

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function idbPut(key: string, value: string) {
  void openDb().then((db) => {
    if (!db) return
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
    } catch {
      /* ignore */
    }
  })
}

function idbDelete(key: string) {
  void openDb().then((db) => {
    if (!db) return
    try {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(key)
    } catch {
      /* ignore */
    }
  })
}

// One-time rename of legacy 'meister-ai-*' keys to 'manas-ai-*'.
// Runs during storeInit, after IDB hydration, covering both IDB and
// not-yet-migrated localStorage copies. Existing new keys always win.
const LEGACY_AI_PREFIX = 'meister-ai'
const AI_PREFIX = 'manas-ai'

async function migrateRenamedKeys() {
  const candidates = new Set<string>()
  for (const k of cache.keys()) if (k.startsWith(LEGACY_AI_PREFIX)) candidates.add(k)
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(LEGACY_AI_PREFIX)) candidates.add(k)
    }
  } catch {
    /* ignore */
  }
  for (const oldKey of candidates) {
    const newKey = AI_PREFIX + oldKey.slice(LEGACY_AI_PREFIX.length)
    let value: string | null = cache.get(oldKey) ?? null
    if (value == null) {
      try {
        value = localStorage.getItem(oldKey)
      } catch {
        value = null
      }
    }
    if (value == null) continue
    let taken = cache.has(newKey)
    if (!taken) {
      try {
        taken = localStorage.getItem(newKey) != null
      } catch {
        /* ignore */
      }
    }
    if (!taken) {
      cache.set(newKey, value)
      try {
        localStorage.setItem(newKey, value)
      } catch {
        /* ignore */
      }
      idbPut(newKey, value)
    }
    cache.delete(oldKey)
    try {
      localStorage.removeItem(oldKey)
    } catch {
      /* ignore */
    }
    idbDelete(oldKey)
  }
}

/** Hydrate the in-memory cache from IndexedDB. Call once before first render. */
export async function storeInit(): Promise<void> {
  const db = await openDb()
  if (db) await hydrateFromIdb(db)
  await migrateRenamedKeys()
}

async function hydrateFromIdb(db: IDBDatabase): Promise<void> {
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAllKeys()
      const reqVals = tx.objectStore(STORE).getAll()
      let keys: IDBValidKey[] = []
      let vals: unknown[] = []
      req.onsuccess = () => {
        keys = req.result as IDBValidKey[]
      }
      reqVals.onsuccess = () => {
        vals = reqVals.result as unknown[]
        keys.forEach((k, i) => {
          if (typeof k === 'string' && typeof vals[i] === 'string') cache.set(k, vals[i] as string)
        })
        resolve()
      }
      reqVals.onerror = () => resolve()
      req.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export function storeGet(key: string): string | null {
  if (cache.has(key)) return cache.get(key) ?? null
  try {
    const v = localStorage.getItem(key)
    if (v != null) {
      cache.set(key, v)
      idbPut(key, v) // migrate lazily
    }
    return v
  } catch {
    return null
  }
}

export function storeSet(key: string, value: string): void {
  cache.set(key, value)
  try {
    localStorage.setItem(key, value) // keep as offline fallback
  } catch {
    /* quota — IDB still has it */
  }
  const existing = pendingWrites.get(key)
  if (existing) clearTimeout(existing)
  pendingWrites.set(
    key,
    setTimeout(() => {
      pendingWrites.delete(key)
      idbPut(key, value)
    }, 250),
  )
}

export function storeDelete(key: string): void {
  cache.delete(key)
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
  const existing = pendingWrites.get(key)
  if (existing) clearTimeout(existing)
  idbDelete(key)
}
