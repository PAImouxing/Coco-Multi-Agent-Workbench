import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'

export {
  canDeleteVaultDiskHistory,
  collectLinkedVaultKeysForRemoval,
  dedupeAndFilterVaultSessions,
  extractOrcaJournalId,
  filterAvailableVaultSessions,
  filterVaultSessionsById,
  getRecentSessionVaultKeys,
  getVaultSessionIdentity,
  getVaultSessionKey,
  getVaultSessionMatchKeys,
  isProtectedExternalIdeVaultPath,
  isSyntheticVaultFilePath,
  toRawVaultRecentSession,
  vaultSessionTimestamp
} from './coco-vault-session-identity'

const GENERIC_VAULT_TITLES = new Set([
  'home',
  '~',
  'untitled',
  'new chat',
  '未命名会话',
  '历史会话'
])

function isSystemBootstrapPrompt(text: string): boolean {
  const trimmed = text.trim()
  return (
    trimmed.startsWith('[Orca:') ||
    trimmed.startsWith('Orca: you were just created') ||
    trimmed.startsWith('Orca: you are in your first run')
  )
}

function isGenericVaultTitle(title: string | null | undefined): boolean {
  const trimmed = title?.trim() ?? ''
  if (!trimmed) {
    return true
  }
  if (GENERIC_VAULT_TITLES.has(trimmed.toLowerCase())) {
    return true
  }
  return isSystemBootstrapPrompt(trimmed)
}

function truncateSingleLine(text: string, maxChars: number): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(singleLine)
  if (chars.length <= maxChars) {
    return singleLine
  }
  return `${chars.slice(0, maxChars).join('')}…`
}

function extractCwdDisplayLabel(cwd: string | null | undefined): string | null {
  const normalized = (cwd ?? '').trim().replace(/\\/g, '/').replace(/\/+$/g, '')
  if (!normalized) {
    return null
  }
  const botMatch = normalized.match(/(?:^|\/)bots\/([^/]+)$/i)
  if (botMatch?.[1]) {
    const rawBot = botMatch[1]
    // 侧栏行首已有代理官方图标，去掉重复代理前缀避免 224px 窄栏把区分后缀截断
    const compactBot = rawBot.replace(/^(?:antigravity|codex|claude)-/i, '')
    return /^\d+$/.test(compactBot) ? `Bot #${compactBot}` : compactBot
  }
  if (/^(?:[A-Za-z]:\/Users\/[^/]+|\/Users\/[^/]+|\/home\/[^/]+)$/i.test(normalized)) {
    return null
  }
  const lastSegment = normalized.split('/').at(-1)?.trim() ?? ''
  if (!lastSegment || lastSegment === '~') {
    return null
  }
  return lastSegment
}

function formatCompactSessionTime(
  iso: string | null | undefined,
  includeTime: boolean
): string | null {
  if (!iso) {
    return null
  }
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) {
    return null
  }
  const date = new Date(ts)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  if (!includeTime) {
    return `${mm}-${dd}`
  }
  const hh = String(date.getHours()).padStart(2, '0')
  const mi = String(date.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}

export function formatVaultSessionDisplayTitle(
  session: AiVaultSession,
  fallbackAgentName: string
): string {
  const rawTitle = session.title?.trim() ?? ''
  if (!isGenericVaultTitle(rawTitle)) {
    return rawTitle
  }

  const preview = Array.isArray(session.previewMessages) ? session.previewMessages : []
  const meaningfulUser = preview.find(
    (msg) => msg.role === 'user' && msg.text?.trim() && !isSystemBootstrapPrompt(msg.text)
  )
  if (meaningfulUser?.text) {
    return truncateSingleLine(meaningfulUser.text, 22)
  }

  const cwdLabel = extractCwdDisplayLabel(session.cwd)
  const timeSource = session.updatedAt || session.modifiedAt
  if (cwdLabel) {
    const shortDate = formatCompactSessionTime(timeSource, false)
    return shortDate ? `${cwdLabel} · ${shortDate}` : cwdLabel
  }

  const hasBootstrap =
    isSystemBootstrapPrompt(rawTitle) ||
    preview.some((msg) => msg.text?.trim() && isSystemBootstrapPrompt(msg.text))
  const shortTime = formatCompactSessionTime(timeSource, true)
  if (hasBootstrap) {
    return shortTime ? `${fallbackAgentName} 初始化 · ${shortTime}` : `${fallbackAgentName} 初始化`
  }
  return shortTime ? `${fallbackAgentName} 会话 · ${shortTime}` : `${fallbackAgentName} 会话`
}

export function formatVaultSessionTooltip(
  session: AiVaultSession,
  agentName: string,
  displayTitle: string
): string {
  const lines = [`${agentName} · ${displayTitle}`]
  if (session.cwd?.trim()) {
    lines.push(`目录：${session.cwd.trim()}`)
  }
  const timeText = formatCompactSessionTime(session.updatedAt || session.modifiedAt, true)
  if (timeText) {
    lines.push(`更新：${timeText}`)
  }
  return lines.join('\n')
}
