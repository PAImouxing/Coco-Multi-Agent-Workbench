import React from 'react'
import { CocoAgentIcon } from './CocoAgentIcons'
import { resolveCocoAgentById } from './coco-agent-catalog'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'

export function CocoSidebarArchivedSection(props: {
  archivedSessions: readonly CocoRecentSession[]
  showArchived: boolean
  selectedIds: ReadonlySet<string>
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry | null
  onToggleShow: () => void
  onRowClick: (event: React.MouseEvent, sessionId: string) => void
  onDeleteSelected: () => void
  onClearSelection: () => void
  onRestore: (sessionId: string) => void
  onContextMenu: (session: CocoRecentSession, x: number, y: number) => void
}): React.JSX.Element | null {
  const {
    archivedSessions,
    showArchived,
    selectedIds,
    agentMap,
    fallbackAgent,
    onToggleShow,
    onRowClick,
    onDeleteSelected,
    onClearSelection,
    onRestore,
    onContextMenu
  } = props

  if (archivedSessions.length === 0) {
    return null
  }

  return (
    <>
      <div className="coco-v2-archived-header">
        <button type="button" className="coco-v2-archived-toggle" onClick={onToggleShow}>
          <span>已归档（保留记忆）</span>
          {selectedIds.size === 0 ? (
            <span>
              {showArchived ? '▾ ' : '▸ '}
              {archivedSessions.length}
            </span>
          ) : null}
        </button>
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
        ) : null}
      </div>
      {showArchived
        ? archivedSessions.map((session) => {
            const boundAgent = session.agentId
              ? resolveCocoAgentById(session.agentId, agentMap)
              : (fallbackAgent ?? resolveCocoAgentById('', agentMap))
            return (
              <div
                key={session.id}
                className="coco-v2-list-item coco-v2-archived-row coco-v2-selectable-row"
                data-archived-id={session.id}
                data-selected={selectedIds.has(session.id) ? 'true' : 'false'}
                onClick={(event) => onRowClick(event, session.id)}
                onContextMenu={(event) => {
                  event.preventDefault()
                  onContextMenu(session, event.clientX, event.clientY)
                }}
              >
                <span className="coco-v2-item-main">
                  <CocoAgentIcon agent={boundAgent} />
                  <span className="coco-v2-item-title">{session.title}</span>
                </span>
                <button
                  type="button"
                  className="coco-v2-restore-chip"
                  onClick={(event) => {
                    event.stopPropagation()
                    onRestore(session.id)
                  }}
                >
                  恢复
                </button>
              </div>
            )
          })
        : null}
    </>
  )
}
