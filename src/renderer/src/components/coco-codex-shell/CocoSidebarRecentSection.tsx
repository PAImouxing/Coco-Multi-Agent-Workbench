import React from 'react'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'
import { mapVaultAgentToCocoAgentId } from './coco-codex-quota-helper'
import {
  formatVaultSessionDisplayTitle,
  formatVaultSessionTooltip,
  getVaultSessionKey,
  toRawVaultRecentSession
} from './coco-vault-session-actions'
import { CocoAgentIcon } from './CocoAgentIcons'

export function CocoSidebarRecentSection(props: {
  visibleSessions: CocoRecentSession[]
  topVaultSessions: AiVaultSession[]
  activeSessionId: string | null
  selectedIds: ReadonlySet<string>
  agentMap: Map<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  onRowClick: (event: React.MouseEvent, sessionId: string, openDefault: () => void) => void
  onActivateSession: (session: CocoRecentSession) => void
  onOpenVaultSession: (session: AiVaultSession, mappedAgentId: string) => void
  onClearSelection: () => void
  onContextMenu: (session: CocoRecentSession, x: number, y: number, isRawVault?: boolean) => void
}): React.JSX.Element {
  const {
    visibleSessions,
    topVaultSessions,
    activeSessionId,
    selectedIds,
    agentMap,
    fallbackAgent,
    onRowClick,
    onActivateSession,
    onOpenVaultSession,
    onClearSelection,
    onContextMenu
  } = props

  return (
    <>
      <div className="coco-v2-section-label">
        <span>最近</span>
        {selectedIds.size > 0 ? (
          <button
            type="button"
            className="coco-v2-sel-pill"
            title="点击或按 Esc 取消多选"
            onClick={onClearSelection}
          >
            已选 {selectedIds.size} 项 ×
          </button>
        ) : (
          <span>{visibleSessions.length + topVaultSessions.length}</span>
        )}
      </div>

      {visibleSessions.map((session) => {
        const boundAgent = agentMap.get(session.agentId) ?? fallbackAgent
        return (
          <button
            key={session.id}
            type="button"
            className="coco-v2-list-item coco-v2-selectable-row"
            data-session-id={session.id}
            data-active={activeSessionId === session.id ? 'true' : 'false'}
            data-selected={selectedIds.has(session.id) ? 'true' : 'false'}
            onClick={(event) => onRowClick(event, session.id, () => onActivateSession(session))}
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
        const label = formatVaultSessionDisplayTitle(vs, boundAgent.name)
        const tooltip = formatVaultSessionTooltip(vs, boundAgent.name, label)
        const vaultKey = getVaultSessionKey(vs)
        return (
          <button
            key={vaultKey}
            type="button"
            className="coco-v2-list-item coco-v2-selectable-row"
            data-session-id={vaultKey}
            data-active={activeSessionId === vaultKey ? 'true' : 'false'}
            data-selected={selectedIds.has(vaultKey) ? 'true' : 'false'}
            title={tooltip}
            onClick={(event) =>
              onRowClick(event, vaultKey, () => onOpenVaultSession(vs, mappedAgentId))
            }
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
