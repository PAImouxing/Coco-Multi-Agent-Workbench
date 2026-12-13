import React from 'react'
import { Check, RefreshCw, Rocket } from 'lucide-react'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import type {
  MultiModelTeamGroup,
  TeamBotEmployee,
  TeamCoreRole,
  TeamGroupMemoryPaths
} from '../../../../shared/orchestration/multi-model-team-groups'
import type { SelectableAgentOption } from '@/components/team-preset/TeamRoleCard'
import { BotGroupChat } from '@/components/bots/BotGroupChat'
import type { BotGroupTimelineSnapshot } from '@/components/bots/use-bot-group-timeline-snapshot'
import { CocoTeamRolesCard } from './CocoTeamRolesCard'
import { CocoTeamWorktreesCard } from './CocoTeamWorktreesCard'
import { CocoTeamMemoryCard } from './CocoTeamMemoryCard'
import { CocoTeamCommandBar } from './CocoTeamCommandBar'
import { CocoTeamMemberDrawer } from './CocoTeamMemberDrawer'
import { CocoGroupTimelineInspector, type GroupInspectorTabKey } from './CocoGroupTimelineInspector'
import type { MatchedGroupWorktrees } from './coco-team-room-helper'

export function CocoTeamChatPanel(props: {
  group: MultiModelTeamGroup
  members: readonly TeamBotEmployee[]
  activeNativeGroup: BotGroup | null
  baselineAnchor: string | null
  roomSyncing: boolean
  roomSyncError: string | null
  busy: boolean
  onOpenMemory: () => void
  onOpenDiff: () => void
  onOpenOverview: () => void
  onSelectMember: (memberId: string) => void
  onSyncRoom: () => void
  chatHostRef?: React.RefObject<HTMLDivElement | null>
  onTimelineSnapshot?: (snapshot: BotGroupTimelineSnapshot) => void
}): React.JSX.Element {
  const {
    group,
    members,
    activeNativeGroup,
    baselineAnchor,
    roomSyncing,
    roomSyncError,
    busy,
    onOpenMemory,
    onOpenDiff,
    onOpenOverview,
    onSelectMember,
    onSyncRoom,
    chatHostRef,
    onTimelineSnapshot
  } = props
  return (
    <div className="coco-v2-team-chat-stage">
      <CocoTeamCommandBar
        group={group}
        members={members}
        baselineSummary={baselineAnchor}
        dirtyFileCount={0}
        onOpenMemory={onOpenMemory}
        onOpenDiff={onOpenDiff}
        onSelectMember={onSelectMember}
        onOpenOverview={onOpenOverview}
      />
      <div ref={chatHostRef} className="coco-v2-team-chat-host">
        {activeNativeGroup ? (
          <BotGroupChat
            key={activeNativeGroup.id}
            roomId={activeNativeGroup.id}
            tabId={`coco-team-room:${group.id}`}
            isVisible
            isFocusedGroup
            embeddedInCocoShell
            onTimelineSnapshot={onTimelineSnapshot}
          />
        ) : (
          <div className="coco-v2-team-chat-empty">
            <div className="coco-v2-empty-card">
              <h2 className="coco-v2-empty-title">
                {roomSyncing ? '正在初始化原位指挥群聊…' : `「${group.name}」原位指挥群聊待就绪`}
              </h2>
              <p className="coco-v2-empty-desc">
                {roomSyncError ||
                  '同步后会直接在本画布原位挂载多模型群聊：只读军师自动受物理审批拦截，输入 @ 弹出微信式选人浮层，自动接力默认 3 轮熔断。'}
              </p>
              <div className="coco-v2-empty-actions">
                <button
                  type="button"
                  className="coco-v2-btn-primary"
                  disabled={roomSyncing || busy}
                  onClick={onSyncRoom}
                >
                  <RefreshCw size={14} />
                  <span>{roomSyncing ? '同步中…' : '同步并进入原位群聊'}</span>
                </button>
                <button type="button" className="coco-v2-btn-secondary" onClick={onOpenOverview}>
                  先检查成员与工作区
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function CocoTeamOverviewPanel(props: {
  group: MultiModelTeamGroup
  members: readonly TeamBotEmployee[]
  selectedMemberId: string | null
  isSynced: boolean
  isDirty: boolean
  busy: boolean
  roomSyncing: boolean
  agentLabelMap: ReadonlyMap<string, string>
  matchedWorktrees: MatchedGroupWorktrees
  activeWorktreeId: string | null
  onSyncRoom: () => void
  onLaunchCommander: () => void
  onOpenRolePicker: (role: TeamCoreRole, target: HTMLElement) => void
  onSelectMember: (memberId: string) => void
  onCreateWorktree: () => void
  onImportRepo: () => void
  onWorktreeAction: (worktreeId: string, action: 'chat' | 'terminal' | 'diff') => void
}): React.JSX.Element {
  const {
    group,
    members,
    selectedMemberId,
    isSynced,
    isDirty,
    busy,
    roomSyncing,
    agentLabelMap,
    matchedWorktrees,
    activeWorktreeId,
    onSyncRoom,
    onLaunchCommander,
    onOpenRolePicker,
    onSelectMember,
    onCreateWorktree,
    onImportRepo,
    onWorktreeAction
  } = props
  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-team-subbar">
          <span
            className={`coco-v2-tag ${isSynced && !isDirty ? 'coco-v2-tag-success' : 'coco-v2-tag-warn'}`}
          >
            {isSynced && !isDirty ? `已同步 /${group.skillId}` : '有未同步变更'}
          </span>
          <div className="coco-v2-canvas-actions">
            <button
              type="button"
              className="coco-v2-btn-secondary"
              disabled={roomSyncing || busy}
              onClick={onSyncRoom}
            >
              <RefreshCw size={13} />
              <span>同步权限与角色到群聊</span>
            </button>
            <button
              type="button"
              className="coco-v2-btn-primary"
              disabled={busy}
              onClick={onLaunchCommander}
            >
              <Rocket size={13} />
              <span>单聊启动总指挥</span>
            </button>
          </div>
        </div>
        <CocoTeamRolesCard
          group={group}
          members={[...members]}
          selectedMemberId={selectedMemberId}
          isSynced={isSynced}
          isDirty={isDirty}
          busy={busy}
          agentLabelMap={agentLabelMap}
          onSync={onSyncRoom}
          onOpenRolePicker={onOpenRolePicker}
          onSelectMember={onSelectMember}
        />
        <CocoTeamWorktreesCard
          matched={matchedWorktrees}
          activeWorktreeId={activeWorktreeId}
          onCreateWorktree={onCreateWorktree}
          onImportRepo={onImportRepo}
          onWorktreeAction={onWorktreeAction}
        />
      </div>
    </div>
  )
}

export function CocoTeamMemoryPanel(props: {
  group: MultiModelTeamGroup
  isolateWithinProject: boolean
  memoryPaths: TeamGroupMemoryPaths | null
  onMemoryPathsChange: (paths: TeamGroupMemoryPaths | null) => void
  onSkillSyncedChange: (synced: boolean) => void
}): React.JSX.Element {
  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <CocoTeamMemoryCard {...props} />
      </div>
    </div>
  )
}

export function CocoTeamRolePopover(props: {
  menuRef: React.RefObject<HTMLDivElement | null>
  left: number
  top: number
  agentOptions: readonly SelectableAgentOption[]
  selectedAgentId: string
  onSelect: (agentId: string) => void
}): React.JSX.Element {
  const { menuRef, left, top, agentOptions, selectedAgentId, onSelect } = props
  return (
    <div ref={menuRef} className="coco-v2-popover" style={{ left, top, minWidth: 224 }} role="menu">
      <div className="coco-v2-popover-title">指派宿主真实代理</div>
      {agentOptions.map((option) => (
        <button
          key={option.id}
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => onSelect(option.id)}
        >
          <span className="coco-v2-item-title">{option.label}</span>
          {selectedAgentId === option.id ? <Check size={14} /> : null}
        </button>
      ))}
    </div>
  )
}

export function CocoTeamRightPanel(props: {
  group: MultiModelTeamGroup
  nativeGroupId: string | null
  viewTab: 'chat' | 'overview' | 'memory'
  drawerTarget: {
    key: string
    member: TeamBotEmployee | null
    isCommanderFallback: boolean
  } | null
  commanderMember: TeamBotEmployee | null
  commanderLabel: string
  agentOptions: readonly SelectableAgentOption[]
  isDirty: boolean
  busy: boolean
  timelineSnapshot: BotGroupTimelineSnapshot
  observedTurnDurationsMs: ReadonlyMap<string, number>
  matchedWorktrees: MatchedGroupWorktrees
  activeWorktreeId: string | null
  inspectorTab: GroupInspectorTabKey
  onSelectInspectorTab: (tab: GroupInspectorTabKey) => void
  onJumpToAnchor: (anchorId: string, messageId?: string) => void
  onWorktreeAction: (worktreeId: string, action: 'chat' | 'terminal' | 'diff') => void
  onCloseDrawer: () => void
  onSaveMember: (payload: Omit<TeamBotEmployee, 'id'> & { id?: string }) => void
  onRemoveMember: (employeeId: string) => void
  onSyncGroup: () => void
}): React.JSX.Element | null {
  const {
    group,
    nativeGroupId,
    viewTab,
    drawerTarget,
    commanderMember,
    commanderLabel,
    agentOptions,
    isDirty,
    busy,
    timelineSnapshot,
    observedTurnDurationsMs,
    matchedWorktrees,
    activeWorktreeId,
    inspectorTab,
    onSelectInspectorTab,
    onJumpToAnchor,
    onWorktreeAction,
    onCloseDrawer,
    onSaveMember,
    onRemoveMember,
    onSyncGroup
  } = props
  if (drawerTarget) {
    return (
      <CocoTeamMemberDrawer
        key={drawerTarget.key}
        group={group}
        member={drawerTarget.member}
        isCommanderFallback={drawerTarget.isCommanderFallback}
        agentOptions={agentOptions}
        isDirty={isDirty}
        busy={busy}
        onClose={onCloseDrawer}
        onSave={onSaveMember}
        onRemoveFromGroup={onRemoveMember}
        onSyncGroup={onSyncGroup}
      />
    )
  }
  if (viewTab !== 'chat') {
    return null
  }
  return (
    <CocoGroupTimelineInspector
      key={`${group.id}:${nativeGroupId ?? 'pending'}`}
      commanderAgentId={group.commanderAgent}
      commanderBotId={commanderMember?.id}
      commanderName={commanderMember?.name ?? commanderLabel}
      messages={timelineSnapshot.messages}
      activeOperationIds={timelineSnapshot.activeOperationIds}
      observedTurnDurationsMs={observedTurnDurationsMs}
      matchedWorktrees={matchedWorktrees}
      activeWorktreeId={activeWorktreeId}
      activeTab={inspectorTab}
      onSelectTab={onSelectInspectorTab}
      onJumpToAnchor={onJumpToAnchor}
      onWorktreeAction={onWorktreeAction}
    />
  )
}
