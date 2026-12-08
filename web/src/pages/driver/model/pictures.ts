// Photos and signatures that have not reached the office yet. They are too big for
// localStorage, and the queue of reports only names them.
const STORE = 'pictures'

/** Kept here too, for a phone that will not store (private mode). */
const inMemory = new Map<string, Blob>()

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('driver', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE)
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const database = opening.result
      const transaction = database.transaction(STORE, mode)
      const request = action(transaction.objectStore(STORE))
      transaction.oncomplete = () => {
        database.close()
        resolve(request.result)
      }
      transaction.onabort = () => {
        database.close()
        reject(transaction.error)
      }
    }
  })
}

export const pictures = {
  async keep(key: string, picture: Blob) {
    inMemory.set(key, picture)
    await run('readwrite', (store) => store.put(picture, key)).catch(() => {})
  },
  async get(key: string): Promise<Blob | undefined> {
    return inMemory.get(key) ?? (await run<Blob | undefined>('readonly', (store) => store.get(key)).catch(() => undefined))
  },
  async drop(key: string) {
    inMemory.delete(key)
    await run('readwrite', (store) => store.delete(key)).catch(() => {})
  },
}
