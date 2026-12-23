import {
  GEMINI_DESKTOP_AGENT_ID,
  LEGACY_GEMINI_DESKTOP_AGENT_ID,
  sanitizeAddedBuiltinAgentIds
} from './coco-agent-catalog'
import { buildApiAgentId } from './coco-api-tokens-client'
import type {
  CocoChatMessage,
  CocoRecentSession,
  PersistedShellState
} from './coco-codex-shell-types'
import { parseGeminiApiAccountTokenId } from './coco-gemini-api-policy'

function migrateLegacyDesktopRecordKey<T>(raw: Record<string, T> | undefined): {
  next: Record<string, T> | undefined
  changed: boolean
} {
  if (!raw || typeof raw !== 'object' || !(LEGACY_GEMINI_DESKTOP_AGENT_ID in raw)) {
    return { next: raw, changed: false }
  }
  const cloned: Record<string, T> = { ...raw }
  const legacyValue = cloned[LEGACY_GEMINI_DESKTOP_AGENT_ID]
  delete cloned[LEGACY_GEMINI_DESKTOP_AGENT_ID]
  // Why: preserve existing gemini-web entry when both legacy and new keys exist so migration stays idempotent.
  if (!(GEMINI_DESKTOP_AGENT_ID in cloned) && legacyValue !== undefined) {
    cloned[GEMINI_DESKTOP_AGENT_ID] = legacyValue
  }
  return { next: cloned, changed: true }
}

/**
 * 将历史混杂在 `agentId: 'gemini'` 及旧 `gemini-desktop` 下的配置与会话做无损、幂等拆分迁移：
 * - `desktop-bridge` / `gemini-desktop` -> 独立内置代理 `gemini-web`
 * - `api` + 明确 `api:<tokenId>` -> 归入标准 API 代理体系 `api:<tokenId>`
 * - `cli` / 缺失来源 / 无法识别账号 -> 保持 `agentId: 'gemini'` 只读历史，绝不按默认通道猜测。
 */
export function migrateLegacyGeminiPersistedState(
  persisted: Partial<PersistedShellState>,
  consentAccepted: boolean
): Partial<PersistedShellState> {
  const rawSessions = Array.isArray(persisted.recentSessions) ? persisted.recentSessions : null
  const rawMessages =
    persisted.messagesBySession && typeof persisted.messagesBySession === 'object'
      ? persisted.messagesBySession
      : null
  const rawAddedBuiltin = Array.isArray(persisted.addedBuiltinAgentIds)
    ? persisted.addedBuiltinAgentIds
    : null
  const rawRemovedBuiltin = Array.isArray(persisted.removedBuiltinAgentIds)
    ? persisted.removedBuiltinAgentIds
    : null
  const rawAddedApi = Array.isArray(persisted.addedApiTokenIds) ? persisted.addedApiTokenIds : null

  let hasMigratedDesktopSession = false
  const migratedApiTokenIds: string[] = []
  const sessionAgentOverrides = new Map<string, string>()

  const nextSessions: CocoRecentSession[] | undefined = rawSessions
    ? rawSessions.map((session) => {
        if (!session) {
          return session
        }
        if (session.agentId === LEGACY_GEMINI_DESKTOP_AGENT_ID) {
          hasMigratedDesktopSession = true
          sessionAgentOverrides.set(session.id, GEMINI_DESKTOP_AGENT_ID)
          return { ...session, agentId: GEMINI_DESKTOP_AGENT_ID }
        }
        if (session.agentId !== 'gemini') {
          return session
        }
        if (session.geminiChannel === 'desktop-bridge') {
          hasMigratedDesktopSession = true
          sessionAgentOverrides.set(session.id, GEMINI_DESKTOP_AGENT_ID)
          return { ...session, agentId: GEMINI_DESKTOP_AGENT_ID }
        }
        if (session.geminiChannel === 'api') {
          const tokenId = parseGeminiApiAccountTokenId(session.geminiAccountRef)
          if (tokenId && tokenId !== 'none') {
            if (!migratedApiTokenIds.includes(tokenId)) {
              migratedApiTokenIds.push(tokenId)
            }
            const nextAgentId = buildApiAgentId(tokenId)
            sessionAgentOverrides.set(session.id, nextAgentId)
            return { ...session, agentId: nextAgentId }
          }
        }
        return session
      })
    : undefined

  let nextMessages: Record<string, CocoChatMessage[]> | undefined = rawMessages ?? undefined
  let messagesChanged = false
  if (rawMessages) {
    let cloned: Record<string, CocoChatMessage[]> | null = null
    for (const [sid, list] of Object.entries(rawMessages)) {
      if (!Array.isArray(list)) {
        continue
      }
      const overrideAgentId = sessionAgentOverrides.get(sid)
      let listChanged = false
      const mapped = list.map((msg) => {
        if (!msg) {
          return msg
        }
        if (
          overrideAgentId &&
          (msg.agentId === 'gemini' || msg.agentId === LEGACY_GEMINI_DESKTOP_AGENT_ID)
        ) {
          listChanged = true
          return { ...msg, agentId: overrideAgentId }
        }
        if (msg.agentId === LEGACY_GEMINI_DESKTOP_AGENT_ID) {
          listChanged = true
          return { ...msg, agentId: GEMINI_DESKTOP_AGENT_ID }
        }
        return msg
      })
      if (listChanged) {
        if (!cloned) {
          cloned = { ...rawMessages }
        }
        cloned[sid] = mapped
        messagesChanged = true
      }
    }
    if (cloned) {
      nextMessages = cloned
    }
  }

  const hasDesktopIntent =
    hasMigratedDesktopSession || persisted.geminiChannel === 'desktop-bridge' || consentAccepted
  // Why: honor explicit user removal of gemini-web/gemini-desktop across restarts even if legacy cli channel + consent remain persisted.
  const removedBuiltinSet = new Set<string>(
    sanitizeAddedBuiltinAgentIds(persisted.removedBuiltinAgentIds)
  )
  const desktopExplicitlyRemoved = removedBuiltinSet.has(GEMINI_DESKTOP_AGENT_ID)

  let nextRemovedBuiltin: string[] | undefined = rawRemovedBuiltin ?? undefined
  let removedBuiltinChanged = false
  if (rawRemovedBuiltin && rawRemovedBuiltin.includes(LEGACY_GEMINI_DESKTOP_AGENT_ID)) {
    const rebuilt: string[] = []
    for (const id of rawRemovedBuiltin) {
      const mapped = id === LEGACY_GEMINI_DESKTOP_AGENT_ID ? GEMINI_DESKTOP_AGENT_ID : id
      if (!rebuilt.includes(mapped)) {
        rebuilt.push(mapped)
      }
    }
    nextRemovedBuiltin = rebuilt
    removedBuiltinChanged = true
  }

  let nextAddedApi: string[] | undefined = rawAddedApi ?? undefined
  let addedApiChanged = false
  if (migratedApiTokenIds.length > 0) {
    const missingTokenIds = migratedApiTokenIds.filter((tid) => !rawAddedApi?.includes(tid))
    if (missingTokenIds.length > 0) {
      nextAddedApi = [...(rawAddedApi ?? []), ...missingTokenIds]
      addedApiChanged = true
    }
  }

  let nextAddedBuiltin = rawAddedBuiltin ? [...rawAddedBuiltin] : undefined
  if (
    nextAddedBuiltin &&
    (nextAddedBuiltin.includes('gemini') ||
      nextAddedBuiltin.includes(LEGACY_GEMINI_DESKTOP_AGENT_ID) ||
      (desktopExplicitlyRemoved && nextAddedBuiltin.includes(GEMINI_DESKTOP_AGENT_ID)))
  ) {
    const shouldAddDesktop = hasDesktopIntent && !desktopExplicitlyRemoved
    const keepLegacyGemini = persisted.geminiChannel === 'cli'
    const rebuilt: string[] = []
    for (const id of nextAddedBuiltin) {
      if (id === LEGACY_GEMINI_DESKTOP_AGENT_ID) {
        if (!desktopExplicitlyRemoved && !rebuilt.includes(GEMINI_DESKTOP_AGENT_ID)) {
          rebuilt.push(GEMINI_DESKTOP_AGENT_ID)
        }
        continue
      }
      if (id === GEMINI_DESKTOP_AGENT_ID && desktopExplicitlyRemoved) {
        continue
      }
      if (id === 'gemini') {
        if (shouldAddDesktop && !rebuilt.includes(GEMINI_DESKTOP_AGENT_ID)) {
          rebuilt.push(GEMINI_DESKTOP_AGENT_ID)
        }
        if (keepLegacyGemini && !rebuilt.includes('gemini')) {
          rebuilt.push('gemini')
        }
        continue
      }
      if (!rebuilt.includes(id)) {
        rebuilt.push(id)
      }
    }
    nextAddedBuiltin = rebuilt
  } else if (nextAddedBuiltin && hasMigratedDesktopSession && !desktopExplicitlyRemoved) {
    if (!nextAddedBuiltin.includes(GEMINI_DESKTOP_AGENT_ID)) {
      nextAddedBuiltin = [...nextAddedBuiltin, GEMINI_DESKTOP_AGENT_ID]
    }
  }

  let nextActiveAgentId = persisted.activeAgentId
  const activeSessionOverride =
    typeof persisted.activeSessionId === 'string'
      ? sessionAgentOverrides.get(persisted.activeSessionId)
      : undefined
  if (activeSessionOverride) {
    nextActiveAgentId = activeSessionOverride
  } else if (nextActiveAgentId === LEGACY_GEMINI_DESKTOP_AGENT_ID) {
    nextActiveAgentId = GEMINI_DESKTOP_AGENT_ID
  } else if (nextActiveAgentId === 'gemini') {
    if (persisted.geminiChannel === 'desktop-bridge' && !desktopExplicitlyRemoved) {
      nextActiveAgentId = GEMINI_DESKTOP_AGENT_ID
    } else if (persisted.geminiChannel === 'api' && migratedApiTokenIds.length === 1) {
      nextActiveAgentId = buildApiAgentId(migratedApiTokenIds[0]!)
    }
  }

  const { next: nextSelectedModelByAgent, changed: selectedModelChanged } =
    migrateLegacyDesktopRecordKey(persisted.selectedModelByAgent)
  const { next: nextFastModeByAgent, changed: fastModeChanged } = migrateLegacyDesktopRecordKey(
    persisted.fastModeByAgent
  )

  const addedBuiltinChanged =
    rawAddedBuiltin !== null &&
    nextAddedBuiltin !== undefined &&
    (nextAddedBuiltin.length !== rawAddedBuiltin.length ||
      nextAddedBuiltin.some((id, idx) => rawAddedBuiltin[idx] !== id))

  const changed =
    sessionAgentOverrides.size > 0 ||
    messagesChanged ||
    addedBuiltinChanged ||
    removedBuiltinChanged ||
    addedApiChanged ||
    nextActiveAgentId !== persisted.activeAgentId ||
    selectedModelChanged ||
    fastModeChanged

  if (!changed) {
    return persisted
  }

  return {
    ...persisted,
    ...(nextSessions ? { recentSessions: nextSessions } : {}),
    ...(nextMessages ? { messagesBySession: nextMessages } : {}),
    ...(nextAddedBuiltin ? { addedBuiltinAgentIds: nextAddedBuiltin } : {}),
    ...(nextRemovedBuiltin ? { removedBuiltinAgentIds: nextRemovedBuiltin } : {}),
    ...(nextAddedApi ? { addedApiTokenIds: nextAddedApi } : {}),
    ...(nextSelectedModelByAgent ? { selectedModelByAgent: nextSelectedModelByAgent } : {}),
    ...(nextFastModeByAgent ? { fastModeByAgent: nextFastModeByAgent } : {}),
    ...(nextActiveAgentId !== undefined ? { activeAgentId: nextActiveAgentId } : {})
  }
}
