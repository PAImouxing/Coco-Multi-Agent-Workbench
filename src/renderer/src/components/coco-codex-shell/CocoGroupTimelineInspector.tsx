import React, { useMemo } from 'react'
import type { BotGroupMessage } from '../../../../shared/bots/bot-group-schema'
import { buildGroupTimelineGraph } from '../../../../shared/timeline'
import type { MatchedGroupWorktrees } from './coco-team-room-helper'
import { deriveTaskSummaries } from './coco-timeline-svg-helper'
import {
  CocoTimelineInspectorShell,
  type TimelineInspectorTabDef
} from './CocoTimelineInspectorShell'
import { CocoTimelineChangesPane, CocoTimelineTasksPane } from './CocoTimelineRailLayer'

export type GroupInspectorTabKey = 'timeline' | 'tasks' | 'changes'

export function CocoGroupTimelineInspector(props: {
  commanderAgentId: string
  commanderBotId?: string
  commanderName?: string
  messages: readonly BotGroupMessage[]
  activeOperationIds: ReadonlySet<string>
  observedTurnDurationsMs: ReadonlyMap<string, number>
  matchedWorktrees: MatchedGroupWorktrees
  activeWorktreeId: string | null
  activeTab: GroupInspectorTabKey
  onSelectTab: (tab: GroupInspectorTabKey) => void
  onJumpToAnchor: (anchorId: string, messageId?: string) => void
  onWorktreeAction: (worktreeId: string, action: 'chat' | 'terminal' | 'diff') => void
}): React.JSX.Element {
  const {
    commanderAgentId,
    commanderBotId,
    commanderName,
    messages,
    activeOperationIds,
    observedTurnDurationsMs,
    matchedWorktrees,
    activeWorktreeId,
    activeTab,
    onSelectTab,
    onJumpToAnchor,
    onWorktreeAction
  } = props

  const graph = useMemo(
    () =>
      buildGroupTimelineGraph(messages, {
        commanderBotId,
        commanderName,
        activeOperationIds,
        observedTurnDurationsMs
      }),
    [activeOperationIds, commanderBotId, commanderName, messages, observedTurnDurationsMs]
  )

  const taskItems = useMemo(() => deriveTaskSummaries(messages, graph), [graph, messages])

  const tabs = useMemo<readonly TimelineInspectorTabDef<GroupInspectorTabKey>[]>(
    () => [
      { key: 'timeline', label: '时间线', showErrorBadge: true },
      { key: 'tasks', label: '任务', count: taskItems.length },
      { key: 'changes', label: '改动', count: matchedWorktrees.worktrees.length }
    ],
    [matchedWorktrees.worktrees.length, taskItems.length]
  )

  return (
    <CocoTimelineInspectorShell
      graph={graph}
      tabs={tabs}
      timelineTabKey="timeline"
      activeTab={activeTab}
      onSelectTab={onSelectTab}
      onJumpToAnchor={(anchorId, messageId) => onJumpToAnchor(anchorId, messageId)}
      activeOperationCount={activeOperationIds.size}
      commander={{ agentId: commanderAgentId, name: commanderName }}
      emptyGraphHint="新会话尚未产生协作记录。发送一条消息或 @ 成员后，这里会实时长出主干与并发轨迹。"
      emptyFilterHint="当前筛选条件下暂无事件，切换「全部」查看完整协作轨迹。"
      renderExtraPane={(tab) =>
        tab === 'tasks' ? (
          <CocoTimelineTasksPane taskItems={taskItems} onJumpToAnchor={onJumpToAnchor} />
        ) : (
          <CocoTimelineChangesPane
            matchedWorktrees={matchedWorktrees}
            activeWorktreeId={activeWorktreeId}
            onWorktreeAction={onWorktreeAction}
          />
        )
      }
    />
  )
}
