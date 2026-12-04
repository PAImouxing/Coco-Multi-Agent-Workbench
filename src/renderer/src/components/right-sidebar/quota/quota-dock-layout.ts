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
