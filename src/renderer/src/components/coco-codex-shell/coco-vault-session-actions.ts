import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { AiVaultDeleteSessionResult } from '../../../../shared/ai-vault/contracts/ai-vault-session-deletion'
import type { CocoChatMessage, CocoRecentSession } from './coco-codex-shell-types'
import type { SidebarSelectionScope } from './coco-sidebar-selection'
import {
  canDeleteVaultDiskHistory,
  getVaultSessionKey,
  getVaultSessionMatchKeys,
  toRawVaultRecentSession,
  vaultSessionTimestamp
} from './coco-vault-session-display'

export {
  canDeleteVaultDiskHistory,
  collectLinkedVaultKeysForRemoval,
  dedupeAndFilterVaultSessions,
  extractOrcaJournalId,
  filterAvailableVaultSessions,
  filterVaultSessionsById,
  formatVaultSessionDisplayTitle,
  formatVaultSessionTooltip,
  getRecentSessionVaultKeys,
  getVaultSessionIdentity,
  getVaultSessionKey,
  getVaultSessionMatchKeys,
  isProtectedExternalIdeVaultPath,
  isSyntheticVaultFilePath,
  toRawVaultRecentSession
} from './coco-vault-session-display'

export type SidebarContextMenuState = {
  session: CocoRecentSession
  sessions: CocoRecentSession[]
  scope: SidebarSelectionScope
  isRawVault?: boolean
  x: number
  y: number
}

export type SidebarDeleteTargetItem = {
  session: CocoRecentSession
  agentName: string
}

export type SidebarDeleteTargetState = {
  targets: SidebarDeleteTargetItem[]
  scope: SidebarSelectionScope
}

export function buildVaultSessionMessages(
  session: AiVaultSession,
  mappedAgentId: string
): CocoChatMessage[] {
  const modelName = session.model?.trim() || session.agent
  const baseTs = vaultSessionTimestamp(session) || Date.now()
  const preview = Array.isArray(session.previewMessages) ? session.previewMessages : []
  const mapped: CocoChatMessage[] = []
  for (let i = 0; i < preview.length; i += 1) {
    const item = preview[i]
    const text = item.text?.trim()
    if (!text) {
      continue
    }
    mapped.push({
      id: `vault-msg-${session.id || session.sessionId}-${i}`,
      role: item.role === 'user' ? 'user' : 'assistant',
      content: text,
      agentId: mappedAgentId,
      model: modelName,
      createdAt: (item.timestamp ? Date.parse(item.timestamp) : Number.NaN) || baseTs + i
    })
  }
  if (mapped.length > 0) {
    return mapped
  }
  const summaryLines = [
    `本机历史会话（只读预览）：${session.title?.trim() || '未命名会话'}`,
    session.cwd ? `目录：${session.cwd}` : null,
    session.branch ? `分支：${session.branch}` : null,
    `消息数：${session.messageCount} 条 · 累计 Token：${session.totalTokens}`,
    session.resumeCommand ? `恢复命令：${session.resumeCommand}` : null
  ].filter((line): line is string => Boolean(line))
  return [
    {
      id: `vault-summary-${session.id || session.sessionId}`,
      role: 'assistant',
      content: summaryLines.join('\n'),
      agentId: mappedAgentId,
      model: modelName,
      createdAt: baseTs
    }
  ]
}

function isPreviewOnlyVaultMessages(msgs: readonly CocoChatMessage[] | undefined): boolean {
  if (!Array.isArray(msgs) || msgs.length === 0) {
    return true
  }
  return msgs.every((msg) => msg.id.startsWith('vault-msg-') || msg.id.startsWith('vault-summary-'))
}

export function sanitizePersistedSessions(
  sessions: readonly CocoRecentSession[],
  messagesBySession: Record<string, CocoChatMessage[]>
): CocoRecentSession[] {
  const seenIds = new Set<string>()
  const seenEmptyKey = new Set<string>()
  const out: CocoRecentSession[] = []
  for (const item of sessions) {
    if (!item || typeof item.id !== 'string' || seenIds.has(item.id)) {
      continue
    }
    const msgs = messagesBySession[item.id]
    // 清理旧版本「点一下历史预览即复制进 recentSessions」遗留的只读条目，避免侧栏重复膨胀
    if (
      item.id.startsWith('vault:') &&
      !item.archived &&
      !item.nativeTabId &&
      !item.ptyTabId &&
      isPreviewOnlyVaultMessages(msgs)
    ) {
      continue
    }
    const isEmpty = !Array.isArray(msgs) || msgs.length === 0
    if (isEmpty && !item.archived && !item.nativeTabId) {
      const emptyKey = `${item.agentId}::${item.title.trim()}`
      if (seenEmptyKey.has(emptyKey)) {
        continue
      }
      seenEmptyKey.add(emptyKey)
    }
    seenIds.add(item.id)
    out.push(item)
  }
  return out
}

export function pruneOrphanVaultMessages(
  sessions: readonly CocoRecentSession[],
  messagesBySession: Record<string, CocoChatMessage[]>
): Record<string, CocoChatMessage[]> {
  const validIds = new Set(sessions.map((item) => item.id))
  const next: Record<string, CocoChatMessage[]> = {}
  for (const [id, msgs] of Object.entries(messagesBySession)) {
    if (validIds.has(id) || !id.startsWith('vault:')) {
      next[id] = msgs
    }
  }
  return next
}

/** 仅切换至只读预览态，不把本机历史复制升格进 recentSessions。 */
export function applyOpenVaultSession(
  vaultSession: AiVaultSession,
  mappedAgentId: string
): {
  activeSessionId: string
  activeAgentId: string
  activeSection: 'chat'
  activeDrawer: null
} {
  return {
    activeSessionId: getVaultSessionKey(vaultSession),
    activeAgentId: mappedAgentId,
    activeSection: 'chat',
    activeDrawer: null
  }
}

export function applyArchiveVaultSession(
  recentSessions: readonly CocoRecentSession[],
  activeSessionId: string | null,
  activeDrawer: 'diff' | 'terminal' | 'preview' | 'native-chat' | null,
  vaultSession: AiVaultSession,
  mappedAgentId: string,
  label: string
): {
  recentSessions: CocoRecentSession[]
  activeSessionId: string | null
  activeDrawer: 'diff' | 'terminal' | 'preview' | 'native-chat' | null
} {
  const entry: CocoRecentSession = {
    ...toRawVaultRecentSession(vaultSession, mappedAgentId, label),
    archived: true
  }
  const exists = recentSessions.some((item) => item.id === entry.id)
  const nextSessions = exists
    ? recentSessions.map((item) => (item.id === entry.id ? { ...item, archived: true } : item))
    : [entry, ...recentSessions].slice(0, 40)
  return {
    recentSessions: nextSessions,
    activeSessionId: activeSessionId === entry.id ? null : activeSessionId,
    activeDrawer: activeSessionId === entry.id ? null : activeDrawer
  }
}

export const MAX_HIDDEN_VAULT_KEYS = 5000

export function applyHideVaultSessions(
  hiddenVaultKeys: readonly string[],
  vaultSessions: readonly AiVaultSession[],
  activeSessionId: string | null,
  activeDrawer: 'diff' | 'terminal' | 'preview' | 'native-chat' | null,
  keys: readonly string[]
): {
  hiddenVaultKeys: string[]
  vaultSessions: AiVaultSession[]
  activeSessionId: string | null
  activeDrawer: 'diff' | 'terminal' | 'preview' | 'native-chat' | null
} | null {
  const cleanKeys = keys.map((k) => k.trim()).filter(Boolean)
  if (cleanKeys.length === 0) {
    return null
  }
  const merged = [...new Set([...cleanKeys, ...hiddenVaultKeys])].slice(0, MAX_HIDDEN_VAULT_KEYS)
  const hiddenSet = new Set(merged)
  const clearActive = Boolean(activeSessionId && hiddenSet.has(activeSessionId))
  return {
    hiddenVaultKeys: merged,
    vaultSessions: vaultSessions.filter(
      (vs) => !getVaultSessionMatchKeys(vs).some((key) => hiddenSet.has(key))
    ),
    activeSessionId: clearActive ? null : activeSessionId,
    activeDrawer: clearActive ? null : activeDrawer
  }
}

export function applyDeleteSession(
  recentSessions: readonly CocoRecentSession[],
  messagesBySession: Record<string, CocoChatMessage[]>,
  activeSessionId: string | null,
  sessionId: string
): {
  recentSessions: CocoRecentSession[]
  messagesBySession: Record<string, CocoChatMessage[]>
  activeSessionId: string | null
  activeDrawer?: null
} {
  const nextMessages = { ...messagesBySession }
  delete nextMessages[sessionId]
  return {
    recentSessions: recentSessions.filter((item) => item.id !== sessionId),
    messagesBySession: nextMessages,
    activeSessionId: activeSessionId === sessionId ? null : activeSessionId,
    ...(activeSessionId === sessionId ? { activeDrawer: null } : {})
  }
}

export function formatVaultDeleteFailureReason(
  res: Exclude<AiVaultDeleteSessionResult, { outcome: 'deleted' }>
): string {
  if (res.outcome === 'failed') {
    if (/failed to delete session/i.test(res.error)) {
      return 'Codex CLI 删除失败（可能被后台 codex 进程占用或文件已归档），可关闭相关进程重试或点下方「仅从 Coco 移除」'
    }
    return res.error || '删除本机历史失败'
  }
  switch (res.reason) {
    case 'session-in-use':
      return '该会话正被本机 CLI 占用，请关闭对应终端后重试，或点下方「仅从 Coco 移除」'
    case 'path-outside-known-roots':
      return '历史文件路径不在受管根目录内，无法删除原文件，可点下方「仅从 Coco 移除」'
    case 'non-local-host':
      return '非本机宿主会话不支持删盘，可点下方「仅从 Coco 移除」'
    default:
      return `底层拒绝删除（${res.reason}）`
  }
}

export type VaultDeleteActionResult = {
  ok: boolean
  mode?: 'disk-and-coco' | 'coco-only'
  error?: string
}

export async function deleteVaultHistoryIfSupported(
  target: {
    vaultAgent?: CocoRecentSession['vaultAgent']
    vaultSessionId?: string
    vaultFilePath?: string
    vaultExecutionHostId?: CocoRecentSession['vaultExecutionHostId']
  },
  options?: { deleteDisk?: boolean }
): Promise<VaultDeleteActionResult> {
  // 方案 A 默认安全模式：外部历史默认仅从 Coco 侧栏永久移除，仅在用户显式勾选删盘时才调用底层删盘 IPC
  if (options?.deleteDisk !== true) {
    return { ok: true, mode: 'coco-only' }
  }
  const { vaultAgent, vaultFilePath } = target
  if (!vaultAgent || !vaultFilePath || !canDeleteVaultDiskHistory(target)) {
    return { ok: true, mode: 'coco-only' }
  }
  try {
    const res = await window.api.aiVault.deleteSession({
      agent: vaultAgent,
      sessionId: target.vaultSessionId,
      filePath: vaultFilePath,
      executionHostId: target.vaultExecutionHostId
    })
    if (res.outcome === 'deleted') {
      return { ok: true, mode: 'disk-and-coco' }
    }
    if (res.outcome === 'rejected' && res.reason === 'synthetic-path') {
      return { ok: true, mode: 'coco-only' }
    }
    return { ok: false, error: formatVaultDeleteFailureReason(res) }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '删除本机历史失败' }
  }
}
