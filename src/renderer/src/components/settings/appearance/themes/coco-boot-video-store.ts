import type { CocoThemeId } from './coco-theme-types'

const DB_NAME = 'coco-theme-boot-videos'
const STORE_NAME = 'videos'
const DB_VERSION = 1

function openVideoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
  })
}

export async function saveCocoBootVideo(themeId: CocoThemeId, file: Blob): Promise<boolean> {
  const db = await openVideoDb()
  if (!db) {
    return false
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(file, themeId)
    tx.oncomplete = () => {
      db.close()
      resolve(true)
    }
    tx.onerror = () => {
      db.close()
      resolve(false)
    }
  })
}

export async function loadCocoBootVideoBlob(themeId: CocoThemeId): Promise<Blob | null> {
  const db = await openVideoDb()
  if (!db) {
    return null
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(themeId)
    req.onsuccess = () => {
      db.close()
      resolve(req.result instanceof Blob ? req.result : null)
    }
    req.onerror = () => {
      db.close()
      resolve(null)
    }
  })
}

export async function clearCocoBootVideo(themeId: CocoThemeId): Promise<void> {
  const db = await openVideoDb()
  if (!db) {
    return
  }
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(themeId)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      resolve()
    }
  })
}
