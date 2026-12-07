import React from 'react'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'

export function CocoSidebarArchivedSection(props: {
  archivedSessions: readonly CocoRecentSession[]
  showArchived: boolean
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  onToggleShow: () => void
  onRestore: (sessionId: string) => void
  onContextMenu: (session: CocoRecentSession, x: number, y: number) => void
}): React.JSX.Element | null {
  const {
    archivedSessions,
    showArchived,
    agentMap,
    fallbackAgent,
    onToggleShow,
    onRestore,
    onContextMenu
  } = props

  if (archivedSessions.length === 0) {
    return null
  }

  return (
    <>
      <button type="button" className="coco-v2-archived-toggle" onClick={onToggleShow}>
        <span>已归档（保留记忆）</span>
        <span>
          {showArchived ? '▾ ' : '▸ '}
          {archivedSessions.length}
        </span>
      </button>
      {showArchived
        ? archivedSessions.map((session) => {
            const boundAgent = agentMap.get(session.agentId) ?? fallbackAgent
            return (
              <div
                key={session.id}
                className="coco-v2-list-item coco-v2-archived-row"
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
                  onClick={() => onRestore(session.id)}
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
