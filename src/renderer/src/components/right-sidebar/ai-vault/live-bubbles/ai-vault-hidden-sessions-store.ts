const HIDDEN_SESSIONS_STORAGE_KEY = 'coco:ai-vault:hidden-session-ids:v1'
const MAX_HIDDEN_SESSION_IDS = 500

export function parseHiddenAiVaultSessionIds(raw: string | null): Set<string> {
  if (!raw) {
    return new Set()
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return new Set()
    }
    const result = new Set<string>()
    for (const item of parsed) {
      if (typeof item === 'string') {
        const trimmed = item.trim()
        if (trimmed) {
          result.add(trimmed)
        }
      }
    }
    return result
  } catch {
    return new Set()
  }
}

export function serializeHiddenAiVaultSessionIds(ids: ReadonlySet<string>): string {
  const list = Array.from(ids)
  const trimmed =
    list.length > MAX_HIDDEN_SESSION_IDS ? list.slice(list.length - MAX_HIDDEN_SESSION_IDS) : list
  return JSON.stringify(trimmed)
}

export function addHiddenAiVaultSessionId(
  current: ReadonlySet<string>,
  sessionId: string
): Set<string> {
  const trimmed = sessionId.trim()
  if (!trimmed || current.has(trimmed)) {
    return new Set(current)
  }
  const next = new Set(current)
  next.add(trimmed)
  if (next.size > MAX_HIDDEN_SESSION_IDS) {
    const first = next.values().next().value
    if (typeof first === 'string') {
      next.delete(first)
    }
  }
  return next
}

export function readHiddenAiVaultSessionIds(): Set<string> {
  try {
    return parseHiddenAiVaultSessionIds(window.localStorage.getItem(HIDDEN_SESSIONS_STORAGE_KEY))
  } catch {
    return new Set()
  }
}

export function writeHiddenAiVaultSessionIds(ids: ReadonlySet<string>): void {
  try {
    if (ids.size === 0) {
      window.localStorage.removeItem(HIDDEN_SESSIONS_STORAGE_KEY)
      return
    }
    window.localStorage.setItem(HIDDEN_SESSIONS_STORAGE_KEY, serializeHiddenAiVaultSessionIds(ids))
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
