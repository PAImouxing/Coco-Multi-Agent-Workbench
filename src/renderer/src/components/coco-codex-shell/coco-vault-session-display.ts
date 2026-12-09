import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import {
  isAiVaultDatabaseRowAgent,
  isAiVaultDeletableAgent,
  isAiVaultSyntheticSessionPath
} from '../../../../shared/ai-vault/contracts/ai-vault-session-deletion'
import type { CocoRecentSession } from './coco-codex-shell-types'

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

export function vaultSessionTimestamp(
  session: Pick<AiVaultSession, 'updatedAt' | 'modifiedAt'>
): number {
  return Date.parse(session.updatedAt || session.modifiedAt || '') || 0
}

export function getVaultSessionKey(session: Pick<AiVaultSession, 'id' | 'sessionId'>): string {
  return `vault:${session.id || session.sessionId}`
}

export function getVaultSessionIdentity(
  session: Pick<AiVaultSession, 'agent' | 'id' | 'sessionId'>
): string {
  const sid = session.sessionId?.trim().toLowerCase()
  if (sid) {
    return `${session.agent}:${sid}`
  }
  return getVaultSessionKey(session)
}

export function getRecentSessionVaultKeys(
  session: Pick<CocoRecentSession, 'id' | 'vaultAgent' | 'vaultSessionId'>
): string[] {
  const keys = new Set<string>()
  if (session.id.startsWith('vault:')) {
    keys.add(session.id)
  }
  const sid = session.vaultSessionId?.trim()
  if (sid) {
    keys.add(`vault:${sid}`)
    if (session.vaultAgent) {
      keys.add(`${session.vaultAgent}:${sid.toLowerCase()}`)
    }
  }
  return [...keys]
}

export function isSyntheticVaultFilePath(
  filePath: string | undefined,
  agent?: AiVaultAgent
): boolean {
  if (!filePath || !isAiVaultSyntheticSessionPath(filePath)) {
    return false
  }
  return !agent || !isAiVaultDatabaseRowAgent(agent)
}

export function canDeleteVaultDiskHistory(target: {
  vaultAgent?: CocoRecentSession['vaultAgent']
  vaultFilePath?: string
}): boolean {
  if (!target.vaultAgent || !target.vaultFilePath) {
    return false
  }
  if (!isAiVaultDeletableAgent(target.vaultAgent)) {
    return false
  }
  return !isSyntheticVaultFilePath(target.vaultFilePath, target.vaultAgent)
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

/**
 * 过滤已隐藏/已存在于 recentSessions 的记录，并按 (agent, sessionId) 去重。
 * 同一个会话同时存在真实磁盘 rollout 与 #orca-journal 合成路径时，优先保留真实文件。
 */
export function dedupeAndFilterVaultSessions(
  vaultSessions: readonly AiVaultSession[],
  recentSessions: readonly CocoRecentSession[],
  hiddenVaultKeys: readonly string[],
  limit = 8
): AiVaultSession[] {
  const hiddenSet = new Set(hiddenVaultKeys)
  const existingKeys = new Set<string>()
  for (const item of recentSessions) {
    existingKeys.add(item.id)
    for (const key of getRecentSessionVaultKeys(item)) {
      existingKeys.add(key)
    }
  }

  const chosenByIdentity = new Map<string, { session: AiVaultSession; firstIndex: number }>()
  for (let i = 0; i < vaultSessions.length; i += 1) {
    const vs = vaultSessions[i]
    const vaultKey = getVaultSessionKey(vs)
    const identity = getVaultSessionIdentity(vs)
    if (
      hiddenSet.has(vaultKey) ||
      hiddenSet.has(identity) ||
      existingKeys.has(vaultKey) ||
      existingKeys.has(identity)
    ) {
      continue
    }

    const prev = chosenByIdentity.get(identity)
    if (!prev) {
      chosenByIdentity.set(identity, { session: vs, firstIndex: i })
      continue
    }

    const prevSynthetic = isSyntheticVaultFilePath(prev.session.filePath, prev.session.agent)
    const nextSynthetic = isSyntheticVaultFilePath(vs.filePath, vs.agent)
    const preferNext =
      (prevSynthetic && !nextSynthetic) ||
      (prevSynthetic === nextSynthetic &&
        vaultSessionTimestamp(vs) > vaultSessionTimestamp(prev.session))
    if (preferNext) {
      chosenByIdentity.set(identity, { session: vs, firstIndex: prev.firstIndex })
    }
  }

  return [...chosenByIdentity.values()]
    .sort((a, b) => a.firstIndex - b.firstIndex)
    .slice(0, limit)
    .map((entry) => entry.session)
}

export function toRawVaultRecentSession(
  vs: AiVaultSession,
  mappedAgentId: string,
  label: string
): CocoRecentSession {
  return {
    id: getVaultSessionKey(vs),
    title: label,
    agentId: mappedAgentId,
    branch: vs.branch || undefined,
    vaultSessionId: vs.sessionId || vs.id,
    vaultAgent: vs.agent,
    vaultFilePath: vs.filePath,
    vaultExecutionHostId: vs.executionHostId,
    resumeCommand: vs.resumeCommand || undefined,
    updatedAt: vaultSessionTimestamp(vs) || Date.now()
  }
}

export function filterVaultSessionsById(
  vaultSessions: readonly AiVaultSession[],
  vaultId: string
): AiVaultSession[] {
  const clean = vaultId.trim()
  if (!clean) {
    return [...vaultSessions]
  }
  return vaultSessions.filter(
    (vs) =>
      vs.id !== clean &&
      vs.sessionId !== clean &&
      getVaultSessionKey(vs) !== clean &&
      getVaultSessionIdentity(vs) !== clean
  )
}
