export type CustomBrowserUserDataDir = {
  id: string
  label: string
  userDataDir: string
}

export function normalizeCustomBrowserDirPath(rawPath: string): string {
  const trimmed = rawPath.trim()
  if (!trimmed) {
    return ''
  }
  const withoutTrailing = trimmed.replace(/[\\/]+$/, '')
  return withoutTrailing.length > 0 ? withoutTrailing : trimmed
}

export function deriveCustomBrowserDirLabel(userDataDir: string): string {
  const normalized = normalizeCustomBrowserDirPath(userDataDir)
  if (!normalized) {
    return 'Custom Chrome'
  }
  const parts = normalized.split(/[\\/]/).filter(Boolean)
  const last = parts.at(-1) ?? ''
  if (/^user\s*data$/i.test(last) && parts.length >= 2) {
    return parts.at(-2) ?? last
  }
  return last || 'Custom Chrome'
}

export function normalizeCustomBrowserUserDataDirs(
  entries: readonly CustomBrowserUserDataDir[] | undefined | null
): CustomBrowserUserDataDir[] {
  if (!Array.isArray(entries) || entries.length === 0) {
    return []
  }
  const seen = new Set<string>()
  const result: CustomBrowserUserDataDir[] = []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const userDataDir =
      typeof entry.userDataDir === 'string' ? normalizeCustomBrowserDirPath(entry.userDataDir) : ''
    if (!userDataDir) {
      continue
    }
    const key = userDataDir.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    const id =
      typeof entry.id === 'string' && entry.id.trim().length > 0
        ? entry.id.trim()
        : `custom-${result.length + 1}`
    const label =
      typeof entry.label === 'string' && entry.label.trim().length > 0
        ? entry.label.trim()
        : deriveCustomBrowserDirLabel(userDataDir)
    result.push({ id, label, userDataDir })
  }
  return result
}

export function mergeCustomBrowserUserDataDir(
  existing: readonly CustomBrowserUserDataDir[] | undefined | null,
  rawDirPath: string,
  preferredLabel?: string
): CustomBrowserUserDataDir[] {
  const current = normalizeCustomBrowserUserDataDirs(existing)
  const normalizedPath = normalizeCustomBrowserDirPath(rawDirPath)
  if (!normalizedPath) {
    return current
  }
  const key = normalizedPath.toLowerCase()
  if (current.some((item) => item.userDataDir.toLowerCase() === key)) {
    return current
  }
  const label =
    preferredLabel && preferredLabel.trim().length > 0
      ? preferredLabel.trim()
      : deriveCustomBrowserDirLabel(normalizedPath)
  const baseId = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const idPrefix = baseId ? `custom-${baseId}` : 'custom-browser'
  const existingIds = new Set(current.map((item) => item.id))
  let id = idPrefix
  let suffix = 2
  while (existingIds.has(id)) {
    id = `${idPrefix}-${suffix}`
    suffix += 1
  }
  return [...current, { id, label, userDataDir: normalizedPath }]
}

export function removeCustomBrowserUserDataDir(
  existing: readonly CustomBrowserUserDataDir[] | undefined | null,
  id: string
): CustomBrowserUserDataDir[] {
  return normalizeCustomBrowserUserDataDirs(existing).filter((item) => item.id !== id)
}
