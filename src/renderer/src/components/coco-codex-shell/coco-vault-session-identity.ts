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

export function vaultSessionTimestamp(
  session: Pick<AiVaultSession, 'updatedAt' | 'modifiedAt'>
): number {
  return Date.parse(session.updatedAt || session.modifiedAt || '') || 0
}

export function extractOrcaJournalId(filePath: string | undefined): string | null {
  if (!filePath) {
    return null
  }
  const match = filePath.match(/#orca-journal:([^#/?\s]+)/i)
  const id = match?.[1]?.trim().toLowerCase()
  return id || null
}

/**
 * 外部 IDE 本体历史目录（如 ~/.gemini/antigravity/brain 与 antigravity-ide/brain）自动受保护，
 * 禁止从 Coco 侧栏删除磁盘原始文件，防止清理 Coco 列表时误伤外部 IDE 对话。
 */
export function isProtectedExternalIdeVaultPath(
  filePath: string | undefined,
  agent?: AiVaultAgent
): boolean {
  if (!filePath || agent !== 'antigravity') {
    return false
  }
  const normalized = filePath.replace(/\\/g, '/')
  return /(?:^|\/)\.gemini\/(?:antigravity|antigravity-ide)\/brain\//i.test(normalized)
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

/** 返回该外部历史会话的所有关联键（含原生 ID、structuredSession ID 与 #orca-journal UUID），用于跨源去重与联动隐藏。 */
export function getVaultSessionMatchKeys(
  session: Pick<AiVaultSession, 'agent' | 'id' | 'sessionId' | 'filePath' | 'structuredSession'>
): string[] {
  const keys = new Set<string>()
  keys.add(getVaultSessionKey(session))
  keys.add(getVaultSessionIdentity(session))
  const sid = session.sessionId?.trim()
  if (sid) {
    keys.add(`vault:${sid}`)
    keys.add(`vault:${sid.toLowerCase()}`)
    keys.add(`${session.agent}:${sid.toLowerCase()}`)
  }
  const structuredSid = session.structuredSession?.sessionId?.trim()
  if (structuredSid) {
    const lower = structuredSid.toLowerCase()
    keys.add(`vault:${structuredSid}`)
    keys.add(`vault:${lower}`)
    keys.add(`${session.agent}:${lower}`)
    keys.add(`journal:${lower}`)
  }
  const journalId = extractOrcaJournalId(session.filePath)
  if (journalId) {
    keys.add(`journal:${journalId}`)
    keys.add(`vault:${journalId}`)
    keys.add(`${session.agent}:${journalId}`)
  }
  return [...keys]
}

export function getRecentSessionVaultKeys(
  session: Pick<
    CocoRecentSession,
    'id' | 'vaultAgent' | 'vaultSessionId' | 'vaultStructuredSessionId' | 'vaultFilePath'
  >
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
  const structuredSid = session.vaultStructuredSessionId?.trim()
  if (structuredSid) {
    const lower = structuredSid.toLowerCase()
    keys.add(`vault:${structuredSid}`)
    keys.add(`journal:${lower}`)
    if (session.vaultAgent) {
      keys.add(`${session.vaultAgent}:${lower}`)
    }
  }
  const journalId = extractOrcaJournalId(session.vaultFilePath)
  if (journalId) {
    keys.add(`journal:${journalId}`)
    keys.add(`vault:${journalId}`)
    if (session.vaultAgent) {
      keys.add(`${session.vaultAgent}:${journalId}`)
    }
  }
  return [...keys]
}

export function collectLinkedVaultKeysForRemoval(
  session: Pick<
    CocoRecentSession,
    'id' | 'vaultAgent' | 'vaultSessionId' | 'vaultStructuredSessionId' | 'vaultFilePath'
  >,
  vaultSessions: readonly AiVaultSession[]
): string[] {
  const keySet = new Set(getRecentSessionVaultKeys(session))
  for (const vs of vaultSessions) {
    const vsKeys = getVaultSessionMatchKeys(vs)
    if (vsKeys.some((key) => keySet.has(key))) {
      for (const key of vsKeys) {
        keySet.add(key)
      }
    }
  }
  return [...keySet]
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
  if (isProtectedExternalIdeVaultPath(target.vaultFilePath, target.vaultAgent)) {
    return false
  }
  return !isSyntheticVaultFilePath(target.vaultFilePath, target.vaultAgent)
}

/**
 * 过滤已隐藏/已存在于 recentSessions 的记录，并按所有关联键（含原生 ID、structuredSession ID、#orca-journal UUID）去重。
 * 同一个会话同时存在真实磁盘 rollout 与 #orca-journal 合成路径时，优先保留真实文件。
 */
export function filterAvailableVaultSessions(
  vaultSessions: readonly AiVaultSession[],
  recentSessions: readonly CocoRecentSession[],
  hiddenVaultKeys: readonly string[]
): AiVaultSession[] {
  const hiddenSet = new Set(hiddenVaultKeys)
  const existingKeys = new Set<string>()
  for (const item of recentSessions) {
    existingKeys.add(item.id)
    for (const key of getRecentSessionVaultKeys(item)) {
      existingKeys.add(key)
    }
  }

  type GroupEntry = { session: AiVaultSession; firstIndex: number; keys: Set<string> }
  const groups: GroupEntry[] = []
  const keyToGroup = new Map<string, GroupEntry>()

  for (let i = 0; i < vaultSessions.length; i += 1) {
    const vs = vaultSessions[i]
    const matchKeys = getVaultSessionMatchKeys(vs)
    if (matchKeys.some((key) => hiddenSet.has(key) || existingKeys.has(key))) {
      continue
    }

    let matchedGroup: GroupEntry | undefined
    for (const key of matchKeys) {
      const hit = keyToGroup.get(key)
      if (hit) {
        matchedGroup = hit
        break
      }
    }

    if (!matchedGroup) {
      const entry: GroupEntry = { session: vs, firstIndex: i, keys: new Set(matchKeys) }
      groups.push(entry)
      for (const key of matchKeys) {
        keyToGroup.set(key, entry)
      }
      continue
    }

    const prevSynthetic = isSyntheticVaultFilePath(
      matchedGroup.session.filePath,
      matchedGroup.session.agent
    )
    const nextSynthetic = isSyntheticVaultFilePath(vs.filePath, vs.agent)
    const preferNext =
      (prevSynthetic && !nextSynthetic) ||
      (prevSynthetic === nextSynthetic &&
        vaultSessionTimestamp(vs) > vaultSessionTimestamp(matchedGroup.session))
    if (preferNext) {
      matchedGroup.session = vs
    }
    for (const key of matchKeys) {
      matchedGroup.keys.add(key)
      keyToGroup.set(key, matchedGroup)
    }
  }

  return groups.sort((a, b) => a.firstIndex - b.firstIndex).map((entry) => entry.session)
}

export function dedupeAndFilterVaultSessions(
  vaultSessions: readonly AiVaultSession[],
  recentSessions: readonly CocoRecentSession[],
  hiddenVaultKeys: readonly string[],
  limit = 8
): AiVaultSession[] {
  return filterAvailableVaultSessions(vaultSessions, recentSessions, hiddenVaultKeys).slice(
    0,
    limit
  )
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
    vaultStructuredSessionId: vs.structuredSession?.sessionId || undefined,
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
  const cleanLower = clean.toLowerCase()
  return vaultSessions.filter(
    (vs) =>
      vs.id !== clean &&
      vs.sessionId !== clean &&
      vs.structuredSession?.sessionId !== clean &&
      extractOrcaJournalId(vs.filePath) !== cleanLower &&
      !getVaultSessionMatchKeys(vs).includes(clean)
  )
}
