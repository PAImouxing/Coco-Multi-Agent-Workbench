import { GEMINI_DESKTOP_AGENT_ID, sanitizeAddedBuiltinAgentIds } from './coco-agent-catalog'
import { buildApiAgentId } from './coco-api-tokens-client'
import type {
  CocoChatMessage,
  CocoRecentSession,
  PersistedShellState
} from './coco-codex-shell-types'
import { parseGeminiApiAccountTokenId } from './coco-gemini-api-policy'

/**
 * 将历史混杂在 `agentId: 'gemini'` 下的三类数据按原会话来源与账号引用做无损、幂等拆分迁移：
 * - `desktop-bridge` -> 独立内置本地代理 `gemini-desktop`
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
  const rawAddedApi = Array.isArray(persisted.addedApiTokenIds) ? persisted.addedApiTokenIds : null

  let hasMigratedDesktopSession = false
  const migratedApiTokenIds: string[] = []
  const sessionAgentOverrides = new Map<string, string>()

  const nextSessions: CocoRecentSession[] | undefined = rawSessions
    ? rawSessions.map((session) => {
        if (!session || session.agentId !== 'gemini') {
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
  if (rawMessages && sessionAgentOverrides.size > 0) {
    const cloned: Record<string, CocoChatMessage[]> = { ...rawMessages }
    for (const [sid, targetAgentId] of sessionAgentOverrides.entries()) {
      const list = rawMessages[sid]
      if (Array.isArray(list)) {
        cloned[sid] = list.map((msg) =>
          msg && msg.agentId === 'gemini' ? { ...msg, agentId: targetAgentId } : msg
        )
      }
    }
    nextMessages = cloned
  }

  const hasDesktopIntent =
    hasMigratedDesktopSession || persisted.geminiChannel === 'desktop-bridge' || consentAccepted
  // Why: honor explicit user removal of gemini-desktop across restarts even if legacy cli channel + consent remain persisted.
  const removedBuiltinSet = new Set<string>(
    sanitizeAddedBuiltinAgentIds(persisted.removedBuiltinAgentIds)
  )
  const desktopExplicitlyRemoved = removedBuiltinSet.has(GEMINI_DESKTOP_AGENT_ID)

  let nextAddedApi = rawAddedApi ? [...rawAddedApi] : undefined
  if (migratedApiTokenIds.length > 0) {
    const merged = nextAddedApi ? [...nextAddedApi] : []
    for (const tid of migratedApiTokenIds) {
      if (!merged.includes(tid)) {
        merged.push(tid)
      }
    }
    nextAddedApi = merged
  }

  let nextAddedBuiltin = rawAddedBuiltin ? [...rawAddedBuiltin] : undefined
  if (nextAddedBuiltin && nextAddedBuiltin.includes('gemini')) {
    const shouldAddDesktop = hasDesktopIntent && !desktopExplicitlyRemoved
    const keepLegacyGemini = persisted.geminiChannel === 'cli'
    const rebuilt: string[] = []
    for (const id of nextAddedBuiltin) {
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
  } else if (nextActiveAgentId === 'gemini') {
    if (persisted.geminiChannel === 'desktop-bridge' && !desktopExplicitlyRemoved) {
      nextActiveAgentId = GEMINI_DESKTOP_AGENT_ID
    } else if (persisted.geminiChannel === 'api' && migratedApiTokenIds.length === 1) {
      nextActiveAgentId = buildApiAgentId(migratedApiTokenIds[0]!)
    }
  }

  const addedBuiltinChanged =
    rawAddedBuiltin !== null &&
    nextAddedBuiltin !== undefined &&
    (nextAddedBuiltin.length !== rawAddedBuiltin.length ||
      nextAddedBuiltin.some((id, idx) => rawAddedBuiltin[idx] !== id))

  const changed =
    sessionAgentOverrides.size > 0 ||
    addedBuiltinChanged ||
    nextAddedApi !== rawAddedApi ||
    nextActiveAgentId !== persisted.activeAgentId

  if (!changed) {
    return persisted
  }

  return {
    ...persisted,
    ...(nextSessions ? { recentSessions: nextSessions } : {}),
    ...(nextMessages ? { messagesBySession: nextMessages } : {}),
    ...(nextAddedBuiltin ? { addedBuiltinAgentIds: nextAddedBuiltin } : {}),
    ...(nextAddedApi ? { addedApiTokenIds: nextAddedApi } : {}),
    ...(nextActiveAgentId !== undefined ? { activeAgentId: nextActiveAgentId } : {})
  }
}
