export const QUOTA_DOCK_HEIGHT_STORAGE_KEY = 'coco.rightSidebar.quotaDock.height'
export const QUOTA_DOCK_COLLAPSED_STORAGE_KEY = 'coco.rightSidebar.quotaDock.collapsed'
export const DEFAULT_QUOTA_DOCK_HEIGHT = 248
export const MIN_QUOTA_DOCK_HEIGHT = 120
export const MAX_QUOTA_DOCK_HEIGHT = 520

export function clampQuotaDockHeight(height: number, viewportHeight: number): number {
  const dynamicMax = Math.max(
    MIN_QUOTA_DOCK_HEIGHT,
    Math.min(MAX_QUOTA_DOCK_HEIGHT, Math.floor(viewportHeight * 0.55))
  )
  return Math.max(MIN_QUOTA_DOCK_HEIGHT, Math.min(dynamicMax, Math.round(height)))
}

export function readStoredDockHeight(): number {
  try {
    const raw = window.localStorage.getItem(QUOTA_DOCK_HEIGHT_STORAGE_KEY)
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
    if (Number.isFinite(parsed)) {
      return clampQuotaDockHeight(parsed, window.innerHeight || 800)
    }
  } catch {
    // Ignore storage failures in restricted contexts.
  }
  return DEFAULT_QUOTA_DOCK_HEIGHT
}

export function readStoredCollapsed(): boolean {
  try {
    return window.localStorage.getItem(QUOTA_DOCK_COLLAPSED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function persistQuotaDockStorageKey(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage failures.
  }
}
