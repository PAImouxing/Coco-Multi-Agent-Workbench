import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { isAiVaultDeletableAgent } from '../../../../shared/ai-vault/contracts/ai-vault-session-deletion'
import {
  buildSafeCliCommand,
  type CocoAgentEntry,
  type CocoChatMessage,
  type CocoRecentSession
} from './coco-codex-shell-types'

export type SidebarContextMenuState = {
  session: CocoRecentSession
  isRawVault?: boolean
  x: number
  y: number
}

export type SidebarDeleteTargetState = {
  session: CocoRecentSession
  agentName: string
}

export function getVaultSessionKey(session: AiVaultSession): string {
  return `vault:${session.id || session.sessionId}`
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
    vaultSessionId: vs.id || vs.sessionId,
    vaultAgent: vs.agent,
    vaultFilePath: vs.filePath,
    vaultExecutionHostId: vs.executionHostId,
    resumeCommand: vs.resumeCommand || undefined,
    updatedAt: Date.now()
  }
}

export function buildVaultSessionMessages(
  session: AiVaultSession,
  mappedAgentId: string
): CocoChatMessage[] {
  const modelName = session.model?.trim() || session.agent
  const baseTs = Date.parse(session.updatedAt || session.modifiedAt || '') || Date.now()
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
    `已载入本机历史会话（只读预览）：${session.title?.trim() || '未命名会话'}`,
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
    const isEmpty = !Array.isArray(msgs) || msgs.length === 0
    if (isEmpty && !item.archived) {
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

export function applyOpenVaultSession(
  recentSessions: readonly CocoRecentSession[],
  messagesBySession: Record<string, CocoChatMessage[]>,
  vaultSession: AiVaultSession,
  mappedAgentId: string
): {
  recentSessions: CocoRecentSession[]
  activeSessionId: string
  activeAgentId: string
  activeSection: 'chat'
  activeDrawer: null
  messagesBySession: Record<string, CocoChatMessage[]>
} {
  const id = getVaultSessionKey(vaultSession)
  const label = vaultSession.title?.trim() || '历史会话'
  const existing = recentSessions.some((item) => item.id === id)
  const nextSessions = existing
    ? recentSessions.map((item) =>
        item.id === id ? { ...item, archived: false, updatedAt: Date.now() } : item
      )
    : [
        {
          id,
          title: label,
          agentId: mappedAgentId,
          branch: vaultSession.branch || undefined,
          vaultSessionId: vaultSession.sessionId || vaultSession.id,
          vaultAgent: vaultSession.agent,
          vaultFilePath: vaultSession.filePath,
          vaultExecutionHostId: vaultSession.executionHostId,
          resumeCommand: vaultSession.resumeCommand || undefined,
          updatedAt: Date.now()
        },
        ...recentSessions
      ].slice(0, 40)
  const hasMsgs = (messagesBySession[id]?.length ?? 0) > 0
  return {
    recentSessions: nextSessions,
    activeSessionId: id,
    activeAgentId: mappedAgentId,
    activeSection: 'chat',
    activeDrawer: null,
    messagesBySession: hasMsgs
      ? messagesBySession
      : { ...messagesBySession, [id]: buildVaultSessionMessages(vaultSession, mappedAgentId) }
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
} {
  const nextMessages = { ...messagesBySession }
  delete nextMessages[sessionId]
  return {
    recentSessions: recentSessions.filter((item) => item.id !== sessionId),
    messagesBySession: nextMessages,
    activeSessionId: activeSessionId === sessionId ? null : activeSessionId
  }
}

export async function deleteVaultHistoryIfSupported(target: {
  vaultAgent?: CocoRecentSession['vaultAgent']
  vaultSessionId?: string
  vaultFilePath?: string
  vaultExecutionHostId?: CocoRecentSession['vaultExecutionHostId']
}): Promise<{ ok: boolean; error?: string }> {
  if (!target.vaultAgent || !target.vaultFilePath) {
    return { ok: true }
  }
  if (!isAiVaultDeletableAgent(target.vaultAgent)) {
    return { ok: true }
  }
  try {
    const res = await window.api.aiVault.deleteSession({
      agent: target.vaultAgent,
      sessionId: target.vaultSessionId,
      filePath: target.vaultFilePath,
      executionHostId: target.vaultExecutionHostId
    })
    if (res.outcome === 'deleted') {
      return { ok: true }
    }
    return {
      ok: false,
      error: res.outcome === 'failed' ? res.error : `底层拒绝删除（${res.reason}）`
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '删除本机历史失败' }
  }
}

export function dispatchIsolatedCliCommand(
  getTabs: () => { id: string; ptyId?: string | null }[],
  tabId: string,
  agent: CocoAgentEntry,
  prompt: string,
  resumeCommand?: string
): void {
  const cmd = resumeCommand || buildSafeCliCommand(agent, prompt)
  const tryWrite = (attempt: number): void => {
    const target = getTabs().find((t) => t.id === tabId)
    if (target?.ptyId) {
      window.api.pty.write(target.ptyId, `${cmd}\r`, 'launch')
      return
    }
    if (attempt < 10) {
      window.setTimeout(() => tryWrite(attempt + 1), 250)
    }
  }
  tryWrite(0)
}
