const SAVED_EXPERTS_STORAGE_KEY = 'coco.marketplace.savedExperts.v1'

export function loadSavedExpertIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_EXPERTS_STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function persistSavedExpertIds(ids: string[]): void {
  try {
    window.localStorage.setItem(SAVED_EXPERTS_STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // Ignore storage quota issues in restricted environments.
  }
}
