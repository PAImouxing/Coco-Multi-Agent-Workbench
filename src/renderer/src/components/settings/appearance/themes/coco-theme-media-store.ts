export type CocoThemeMediaSlot = 'bootVideo' | 'wallpaper'

export type CocoStoredMediaEntry = {
  blob: Blob
  mimeType: string
  name: string
  updatedAt: number
}

type MediaStatus = { hasBootVideo: boolean; hasWallpaper: boolean }

function openMediaDb(legacy = false): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (db: IDBDatabase | null): void => {
      if (settled) {
        db?.close()
        return
      }
      settled = true
      clearTimeout(timeout)
      resolve(db)
    }
    const timeout = setTimeout(() => finish(null), 2000)
    try {
      if (!globalThis.indexedDB) {
        finish(null)
        return
      }
      const request = indexedDB.open(legacy ? 'coco-theme-boot-videos' : 'coco-theme-media-v2')
      request.onupgradeneeded = () => {
        if (legacy) {
          // Aborting creation keeps the legacy fallback strictly read-only.
          request.transaction?.abort()
        } else if (!request.result.objectStoreNames.contains('media')) {
          request.result.createObjectStore('media')
        }
      }
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close()
        finish(request.result)
      }
      request.onerror = () => finish(null)
      request.onblocked = () => finish(null)
    } catch {
      finish(null)
    }
  })
}

function accessMedia(
  db: IDBDatabase,
  store: string,
  key: string,
  write: boolean,
  value: CocoStoredMediaEntry | null = null
): Promise<unknown> {
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(store, write ? 'readwrite' : 'readonly')
      const request = write
        ? transaction.objectStore(store).put(value, key)
        : transaction.objectStore(store).get(key)
      transaction.oncomplete = () => {
        db.close()
        resolve(write ? true : request.result)
      }
      transaction.onabort = transaction.onerror = () => {
        db.close()
        resolve(undefined)
      }
    } catch {
      db.close()
      resolve(undefined)
    }
  })
}

function isMediaEntry(value: unknown): value is CocoStoredMediaEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'blob' in value &&
    value.blob instanceof Blob &&
    'mimeType' in value &&
    typeof value.mimeType === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'updatedAt' in value &&
    typeof value.updatedAt === 'number' &&
    Number.isFinite(value.updatedAt)
  )
}

export async function saveCocoThemeMedia(
  themeId: string,
  slot: CocoThemeMediaSlot,
  file: Blob,
  name?: string
): Promise<boolean> {
  try {
    if (!themeId.trim() || !(file instanceof Blob) || file.size === 0) {
      return false
    }
    const db = await openMediaDb()
    if (!db) {
      return false
    }
    return (
      (await accessMedia(db, 'media', `${themeId}:${slot}`, true, {
        blob: file,
        mimeType: file.type,
        name: name ?? (typeof File !== 'undefined' && file instanceof File ? file.name : ''),
        updatedAt: Date.now()
      })) === true
    )
  } catch {
    return false
  }
}

export async function loadCocoThemeMedia(
  themeId: string,
  slot: CocoThemeMediaSlot
): Promise<CocoStoredMediaEntry | null> {
  try {
    if (!themeId.trim()) {
      return null
    }
    const db = await openMediaDb()
    const value = db ? await accessMedia(db, 'media', `${themeId}:${slot}`, false) : undefined
    if (isMediaEntry(value)) {
      return value
    }
    if (value === null || slot !== 'bootVideo') {
      return null
    }
    const legacyDb = await openMediaDb(true)
    const blob = legacyDb ? await accessMedia(legacyDb, 'videos', themeId, false) : undefined
    return blob instanceof Blob ? { blob, mimeType: blob.type, name: '', updatedAt: 0 } : null
  } catch {
    return null
  }
}

export async function clearCocoThemeMedia(
  themeId: string,
  slot: CocoThemeMediaSlot
): Promise<void> {
  try {
    if (!themeId.trim()) {
      return
    }
    const db = await openMediaDb()
    if (db) {
      // A tombstone prevents a cleared boot video from reappearing through legacy fallback.
      await accessMedia(db, 'media', `${themeId}:${slot}`, true, null)
    }
  } catch {
    // Clearing media is best-effort when browser storage is disabled.
  }
}

export async function hasCocoThemeMedia(
  themeId: string,
  slot: CocoThemeMediaSlot
): Promise<MediaStatus> {
  const otherSlot = slot === 'bootVideo' ? 'wallpaper' : 'bootVideo'
  const [entry, otherEntry] = await Promise.all([
    loadCocoThemeMedia(themeId, slot),
    loadCocoThemeMedia(themeId, otherSlot)
  ])
  return {
    hasBootVideo: (slot === 'bootVideo' ? entry : otherEntry) !== null,
    hasWallpaper: (slot === 'wallpaper' ? entry : otherEntry) !== null
  }
}

export function resolveEffectiveMediaSlots(
  status: MediaStatus,
  singleVideoDualUse: boolean
): { bootSource: CocoThemeMediaSlot | null; wallpaperSource: CocoThemeMediaSlot | null } {
  // Callers must verify wallpaper MIME before enabling reverse video reuse.
  return {
    bootSource: status.hasBootVideo
      ? 'bootVideo'
      : singleVideoDualUse && status.hasWallpaper
        ? 'wallpaper'
        : null,
    wallpaperSource: status.hasWallpaper
      ? 'wallpaper'
      : singleVideoDualUse && status.hasBootVideo
        ? 'bootVideo'
        : null
  }
}
