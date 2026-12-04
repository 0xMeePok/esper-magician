/**
 * The callout's own picture, kept in this browser (IndexedDB) like the uploads, so it is still
 * there next visit. A database of its own: it is not one of the uploads in the list.
 */
import { moveOldDatabase } from './oldName.ts'

export type StoredCalloutPicture = { id: string; name: string; type: string; blob: Blob }

const DB_NAME = 'kybernetics-callout'
const DB_VERSION = 1
const STORE = 'picture'
/** There is only ever one: it is replaced, not added to. */
const KEY = 'picture'

/** Opens the database, first bringing over what was saved under the site's old name. */
function openDb(): Promise<IDBDatabase> {
  return moveOldDatabase(DB_NAME, openFresh).then(openFresh)
}

function openFresh(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined' || indexedDB === null) {
    return Promise.reject(new DOMException('IndexedDB is unavailable', 'SecurityError'))
  }
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch (error) {
      reject(error instanceof Error ? error : new DOMException('IndexedDB is unavailable', 'SecurityError'))
      return
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new DOMException('IndexedDB open failed', 'SecurityError'))
  })
}

function run<T>(mode: IDBTransactionMode, makeRequest: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let settled = false
        const finish = (error: unknown, value?: T) => {
          if (settled) return
          settled = true
          db.close()
          if (error) reject(error)
          else resolve(value as T)
        }
        try {
          const tx = db.transaction(STORE, mode)
          const request = makeRequest(tx.objectStore(STORE))
          tx.oncomplete = () => finish(null, request.result)
          tx.onabort = () => finish(tx.error ?? request.error ?? new DOMException('aborted', 'AbortError'))
          tx.onerror = (event) => event.preventDefault()
        } catch (error) {
          finish(error)
        }
      }),
  )
}

function parse(value: unknown): StoredCalloutPicture | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Partial<StoredCalloutPicture>
  if (typeof record.id !== 'string' || typeof record.name !== 'string' || typeof record.type !== 'string') return null
  if (!(record.blob instanceof Blob)) return null
  return { id: record.id, name: record.name, type: record.type, blob: record.blob }
}

export async function readCalloutPicture(): Promise<StoredCalloutPicture | null> {
  return parse(await run<unknown>('readonly', (store) => store.get(KEY)))
}

export async function writeCalloutPicture(picture: StoredCalloutPicture): Promise<void> {
  await run('readwrite', (store) => store.put(picture, KEY))
}

export async function clearCalloutPicture(): Promise<void> {
  await run('readwrite', (store) => store.delete(KEY))
}
