import React from 'react'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import { getVaultSessionKey, toRawVaultRecentSession } from './coco-vault-session-actions'
import { CocoAgentIcon } from './CocoAgentIcons'

export function CocoSidebarRecentSection(props: {
  visibleSessions: CocoRecentSession[]
  topVaultSessions: AiVaultSession[]
  activeSessionId: string | null
  agentMap: Map<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  onActivateSession: (session: CocoRecentSession) => void
  onOpenVaultSession: (session: AiVaultSession, mappedAgentId: string) => void
  onContextMenu: (session: CocoRecentSession, x: number, y: number, isRawVault?: boolean) => void
}): React.JSX.Element {
  const {
    visibleSessions,
    topVaultSessions,
    activeSessionId,
    agentMap,
    fallbackAgent,
    onActivateSession,
    onOpenVaultSession,
    onContextMenu
  } = props

  return (
    <>
      <div className="coco-v2-section-label">
        <span>最近</span>
        <span>{visibleSessions.length + topVaultSessions.length}</span>
      </div>

      {visibleSessions.map((session) => {
        const boundAgent = agentMap.get(session.agentId) ?? fallbackAgent
        return (
          <button
            key={session.id}
            type="button"
            className="coco-v2-list-item"
            data-active={activeSessionId === session.id ? 'true' : 'false'}
            onClick={() => onActivateSession(session)}
            onContextMenu={(event) => {
              event.preventDefault()
              onContextMenu(session, event.clientX, event.clientY)
            }}
          >
            <span className="coco-v2-item-main">
              <CocoAgentIcon agent={boundAgent} />
              <span className="coco-v2-item-title">{session.title}</span>
            </span>
          </button>
        )
      })}

      {topVaultSessions.map((vs) => {
        const mappedAgentId = mapVaultAgentToCocoAgentId(vs.agent)
        const boundAgent = agentMap.get(mappedAgentId) ?? fallbackAgent
        const label = vs.title?.trim() || `${boundAgent.name} 会话`
        const vaultKey = getVaultSessionKey(vs)
        return (
          <button
            key={vaultKey}
            type="button"
            className="coco-v2-list-item"
            data-active={activeSessionId === vaultKey ? 'true' : 'false'}
            title={`${boundAgent.name} · ${label}`}
            onClick={() => onOpenVaultSession(vs, mappedAgentId)}
            onContextMenu={(event) => {
              event.preventDefault()
              onContextMenu(
                toRawVaultRecentSession(vs, mappedAgentId, label),
                event.clientX,
                event.clientY,
                true
              )
            }}
          >
            <span className="coco-v2-item-main">
              <CocoAgentIcon agent={boundAgent} />
              <span className="coco-v2-item-title">{label}</span>
            </span>
          </button>
        )
      })}
    </>
  )
}
