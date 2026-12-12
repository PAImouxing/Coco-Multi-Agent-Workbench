import type { TaskTimelineViewItem } from './task-center-types'

const SENSITIVE_PATH_PATTERN =
  /(^|[\\/])(?:\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.aws|\.git|\.codex|\.claude|id_rsa.*|id_ed25519.*|[^\\/]*(?:secret|credential|token|cookie|password)[^\\/]*|[^\\/]*\.(?:pem|key|pfx|p12|jks|kdbx))($|[\\/])/i

const SENSITIVE_INLINE_PATTERN =
  /-----BEGIN [\w ]*PRIVATE KEY[\s\S]*?(?:-----END [\w ]*PRIVATE KEY-----|$)|(?:api[_-]?key|secret|access[_-]?token|refresh[_-]?token|password|authorization|cookie)\s*["']?\s*[:=]\s*[^\s,;]+|(?:sk-|sk-ant-|ghp_|github_pat_|AIza)[A-Za-z0-9._-]{8,}|Bearer\s+[A-Za-z0-9._-]{10,}/gi

export const TASK_EVIDENCE_KIND_LABELS: Record<TaskTimelineViewItem['kind'], string> = {
  chat: '单聊',
  flow: '工作流',
  file: '代码变更',
  review: '评审',
  repair: '修补',
  verify: '验证',
  clock: '验证',
  link: '关联'
}

export function isSensitiveTaskPath(rawPath: string): boolean {
  return SENSITIVE_PATH_PATTERN.test(rawPath.trim())
}

export function sanitizeTaskSummaryText(raw: string, maxLength = 200): string {
  const collapsed = raw.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim()
  if (!collapsed) {
    return ''
  }
  const redacted = collapsed.replace(SENSITIVE_INLINE_PATTERN, '[已脱敏]')
  if (redacted.length <= maxLength) {
    return redacted
  }
  return `${redacted.slice(0, Math.max(1, maxLength - 1))}…`
}

export function normalizeProjectIsolationKey(projectId: string, fallbackWorkDir?: string): string {
  const trimmedId = projectId.trim()
  if (trimmedId) {
    return trimmedId
  }
  const normalizedPath = (fallbackWorkDir ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '')
  if (!normalizedPath) {
    return 'unknown-project'
  }
  // Windows drive paths are case-insensitive; normalize to avoid duplicate project buckets.
  return /^[a-z]:\//i.test(normalizedPath) ? normalizedPath.toLowerCase() : normalizedPath
}
