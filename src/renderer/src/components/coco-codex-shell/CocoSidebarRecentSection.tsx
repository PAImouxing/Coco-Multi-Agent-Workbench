import React, { useState } from 'react'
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
  showExternalVaultHistory: boolean
  externalVaultCount: number
  activeSessionId: string | null
  selectedIds: ReadonlySet<string>
  agentMap: Map<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  onRowClick: (event: React.MouseEvent, sessionId: string, openDefault: () => void) => void
  onActivateSession: (session: CocoRecentSession) => void
  onOpenVaultSession: (session: AiVaultSession, mappedAgentId: string) => void
  onToggleExternalVaultHistory: () => void
  onClearAllExternalVault: () => void
  onDeleteSelected: () => void
  onClearSelection: () => void
  onContextMenu: (session: CocoRecentSession, x: number, y: number, isRawVault?: boolean) => void
}): React.JSX.Element {
  const {
    visibleSessions,
    topVaultSessions,
    showExternalVaultHistory,
    externalVaultCount,
    activeSessionId,
    selectedIds,
    agentMap,
    fallbackAgent,
    onRowClick,
    onActivateSession,
    onOpenVaultSession,
    onToggleExternalVaultHistory,
    onClearAllExternalVault,
    onDeleteSelected,
    onClearSelection,
    onContextMenu
  } = props

  const [showAllExternalVault, setShowAllExternalVault] = useState(false)
  const displayedVaultSessions = showAllExternalVault
    ? topVaultSessions
    : topVaultSessions.slice(0, 8)
  const totalDisplayed = visibleSessions.length + topVaultSessions.length

  return (
    <>
      <div className="coco-v2-section-label">
        <span>最近</span>
        {selectedIds.size > 0 ? (
          <span className="coco-v2-sel-actions">
            <button
              type="button"
              className="coco-v2-sel-delete"
              title={`删除已选 ${selectedIds.size} 项（快捷键 Delete / Backspace）`}
              onClick={onDeleteSelected}
            >
              删除
            </button>
            <button
              type="button"
              className="coco-v2-sel-pill"
              title="点击或按 Esc 取消多选"
              onClick={onClearSelection}
            >
              已选 {selectedIds.size} ×
            </button>
          </span>
        ) : (
          <span className="coco-v2-section-right">
            {showExternalVaultHistory && externalVaultCount > 0 ? (
              <button
                type="button"
                className="coco-v2-ext-clear"
                title={`一键清空全部 ${externalVaultCount} 条本机扫描历史（可在弹窗中勾选同步删盘）`}
                onClick={onClearAllExternalVault}
              >
                清空
              </button>
            ) : null}
            {externalVaultCount > 0 || showExternalVaultHistory ? (
              <button
                type="button"
                className="coco-v2-ext-toggle"
                data-active={showExternalVaultHistory ? 'true' : 'false'}
                title={
                  showExternalVaultHistory
                    ? '收起本机外部 CLI/IDE 历史，仅显示 Coco 自身对话'
                    : `按需展开本机扫描到的 ${externalVaultCount} 条外部历史`
                }
                onClick={onToggleExternalVaultHistory}
              >
                {showExternalVaultHistory ? '隐藏本机' : `本机 ${externalVaultCount}`}
              </button>
            ) : null}
            <span>{totalDisplayed}</span>
          </span>
        )}
      </div>

      {totalDisplayed === 0 ? (
        <div className="coco-v2-recent-empty">
          <span>暂无对话</span>
          {externalVaultCount > 0 && !showExternalVaultHistory ? (
            <button
              type="button"
              className="coco-v2-recent-empty-link"
              onClick={onToggleExternalVaultHistory}
            >
              查看本机历史
            </button>
          ) : null}
        </div>
      ) : null}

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

      {displayedVaultSessions.map((vs) => {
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

      {showExternalVaultHistory && topVaultSessions.length > 8 ? (
        <button
          type="button"
          className="coco-v2-archived-toggle"
          onClick={() => setShowAllExternalVault((v) => !v)}
        >
          <span>
            {showAllExternalVault
              ? '收起至最近 8 条本机历史'
              : `展开其余 ${topVaultSessions.length - displayedVaultSessions.length} 条本机历史`}
          </span>
        </button>
      ) : null}
    </>
  )
}
