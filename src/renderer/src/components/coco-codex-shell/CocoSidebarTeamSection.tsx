import React, { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import type {
  MultiModelTeamGroup,
  MultiModelTeamWorkspaceState,
  TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import type { BotPipelineDefinition } from '../../../../shared/pipelines/pipeline-types'
import { CocoAgentIconById } from './CocoAgentIcons'
import { CocoBotAvatar } from './CocoBotAvatar'
import { COCO_TEAM_COMMANDER_FALLBACK_ID, type CocoTeamArea } from './coco-codex-shell-types'

function resolveMemberShortTag(emp: TeamBotEmployee): string {
  if (emp.roleTag?.trim()) {
    return emp.roleTag.trim()
  }
  if (emp.coreRole === 'commander') {
    return '总管'
  }
  if (emp.coreRole === 'advisor') {
    return '军师'
  }
  if (emp.coreRole === 'executor') {
    return '执行'
  }
  return emp.roleTitle.slice(0, 4) || '成员'
}

export function CocoSidebarTeamSection(props: {
  workspace: MultiModelTeamWorkspaceState
  activeTeamArea: CocoTeamArea
  selectedMemberId: string | null
  pipelines: readonly BotPipelineDefinition[]
  activePipelineId: string | null
  onOpenNewTeamModal: () => void
  onSelectGroup: (groupId: string) => void
  onSelectMember: (groupId: string, memberId: string) => void
  onOpenAddBotModal: (group: MultiModelTeamGroup) => void
  onSelectPipeline: (pipelineId: string) => void
  onOpenNewPipelineModal: () => void
  onDeleteGroup?: (group: MultiModelTeamGroup) => void
  onDeletePipeline?: (pipeline: BotPipelineDefinition) => void
}): React.JSX.Element {
  const {
    workspace,
    activeTeamArea,
    selectedMemberId,
    pipelines,
    activePipelineId,
    onOpenNewTeamModal,
    onSelectGroup,
    onSelectMember,
    onOpenAddBotModal,
    onSelectPipeline,
    onOpenNewPipelineModal,
    onDeleteGroup,
    onDeletePipeline
  } = props
  const [toggledGroupState, setToggledGroupState] = useState<{
    anchorActiveId: string | undefined
    expanded: Record<string, boolean>
  }>(() => ({
    anchorActiveId: workspace.activeGroupId,
    expanded: workspace.activeGroupId ? { [workspace.activeGroupId]: true } : {}
  }))
  const expandedIds: Record<string, boolean> =
    toggledGroupState.anchorActiveId === workspace.activeGroupId
      ? toggledGroupState.expanded
      : workspace.activeGroupId
        ? { [workspace.activeGroupId]: true }
        : {}
  const [ctxMenu, setCtxMenu] = useState<{
    x: number
    y: number
    kind: 'group' | 'pipeline'
    group?: MultiModelTeamGroup
    pipeline?: BotPipelineDefinition
  } | null>(null)

  useEffect(() => {
    if (!ctxMenu) {
      return
    }
    const close = (): void => setCtxMenu(null)
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close()
      }
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenu])

  const employeeMap = new Map(workspace.employees.map((emp) => [emp.id, emp]))

  const toggleGroup = (groupId: string): void => {
    setToggledGroupState({
      anchorActiveId: workspace.activeGroupId,
      expanded: { ...expandedIds, [groupId]: !expandedIds[groupId] }
    })
  }

  return (
    <>
      {activeTeamArea === 'group' ? (
        <>
          {workspace.groups.length === 0 ? (
            <div className="coco-v2-popover-note">还没有群聊，点下方「新建群聊」开始。</div>
          ) : (
            workspace.groups.map((group) => {
              const isSelected = activeTeamArea === 'group' && group.id === workspace.activeGroupId
              const isOpen = Boolean(expandedIds[group.id])
              const members = group.memberEmployeeIds
                .map((id) => employeeMap.get(id))
                .filter((item): item is TeamBotEmployee => Boolean(item))
              const commanderMember = members.find((item) => item.coreRole === 'commander') ?? null
              const commanderTargetId = commanderMember?.id ?? COCO_TEAM_COMMANDER_FALLBACK_ID
              const nonCommanderMembers = members.filter((item) => item.coreRole !== 'commander')

              return (
                <div key={group.id} className="coco-v2-bot-tree-group">
                  <div
                    className="coco-v2-bot-tree-head"
                    data-active={isSelected && !selectedMemberId ? 'true' : 'false'}
                    role="button"
                    tabIndex={0}
                    title="点击查看群聊，右键可管理或删除"
                    onClick={() => {
                      onSelectGroup(group.id)
                      setToggledGroupState({
                        anchorActiveId: group.id,
                        expanded: { [group.id]: true }
                      })
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setCtxMenu({
                        x: Math.min(event.clientX, window.innerWidth - 170),
                        y: Math.min(event.clientY, window.innerHeight - 100),
                        kind: 'group',
                        group
                      })
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        onSelectGroup(group.id)
                        setToggledGroupState({
                          anchorActiveId: group.id,
                          expanded: { [group.id]: true }
                        })
                      }
                    }}
                  >
                    <button
                      type="button"
                      className="coco-v2-bot-tree-caret"
                      aria-label={isOpen ? '收起群成员' : '展开群成员'}
                      onClick={(event) => {
                        event.stopPropagation()
                        toggleGroup(group.id)
                      }}
                    >
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    <span
                      className="coco-v2-status-dot"
                      data-ready={group.nativeBotGroupId ? 'true' : 'false'}
                    />
                    <span className="coco-v2-bot-tree-name">{group.name}</span>
                    <span className="coco-v2-bot-tree-count">{Math.max(1, members.length)}人</span>
                  </div>

                  {isOpen ? (
                    <div className="coco-v2-bot-tree-children">
                      <button
                        type="button"
                        className="coco-v5-member-row"
                        data-active={
                          isSelected && selectedMemberId === commanderTargetId ? 'true' : 'false'
                        }
                        title="总指挥：点击查看或修改设置"
                        onClick={() => onSelectMember(group.id, commanderTargetId)}
                      >
                        <span className="coco-v5-avatar c0">
                          {commanderMember ? (
                            <CocoBotAvatar
                              avatar={commanderMember.avatar}
                              agentId={commanderMember.agentId}
                              name={commanderMember.name}
                              size={16}
                            />
                          ) : (
                            <CocoAgentIconById agentId={group.commanderAgent} size={15} staysBot />
                          )}
                        </span>
                        <span className="coco-v5-member-meta">
                          <span className="coco-v5-member-top">
                            <span className="coco-v5-member-name">
                              {commanderMember
                                ? commanderMember.name.split(' · ')[0]
                                : group.commanderAgent}
                            </span>
                            <span className="coco-v5-member-tag">总指挥</span>
                          </span>
                          <span className="coco-v5-member-preview">
                            {commanderMember?.roleTitle || '拆方案并自动叫助手分工'}
                          </span>
                        </span>
                      </button>

                      {nonCommanderMembers.map((member, mIdx) => (
                        <button
                          key={member.id}
                          type="button"
                          className="coco-v5-member-row"
                          data-active={
                            isSelected && selectedMemberId === member.id ? 'true' : 'false'
                          }
                          title={`${member.name} — ${member.roleTitle}`}
                          onClick={() => onSelectMember(group.id, member.id)}
                        >
                          <span className={`coco-v5-avatar c${(mIdx + 1) % 5}`}>
                            <CocoBotAvatar
                              avatar={member.avatar}
                              agentId={member.agentId}
                              name={member.name}
                              size={16}
                            />
                          </span>
                          <span className="coco-v5-member-meta">
                            <span className="coco-v5-member-top">
                              <span className="coco-v5-member-name">
                                {member.name.split(' · ')[0]}
                              </span>
                              <span className="coco-v5-member-tag">
                                {resolveMemberShortTag(member)}
                              </span>
                            </span>
                            <span className="coco-v5-member-preview">
                              {member.roleTitle || '待命协作'}
                            </span>
                          </span>
                        </button>
                      ))}

                      <button
                        type="button"
                        className="coco-v2-bot-tree-add"
                        onClick={() => onOpenAddBotModal(group)}
                      >
                        <Plus size={12} />
                        <span>拉入助手</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
          <button
            type="button"
            className="coco-orca-add-row-btn"
            title="新建多模型协作群聊"
            aria-label="新建群聊"
            onClick={onOpenNewTeamModal}
          >
            <Plus size={13} strokeWidth={1.8} />
            <span>新建群聊</span>
          </button>
        </>
      ) : (
        <>
          {pipelines.length === 0 ? (
            <div className="coco-v2-popover-note">还没有常用团队，点下方「新建团队」开始。</div>
          ) : (
            pipelines.map((pipe) => (
              <button
                key={pipe.id}
                type="button"
                className="coco-v2-bt-side-item"
                data-active={
                  activeTeamArea === 'pipeline' && activePipelineId === pipe.id ? 'true' : 'false'
                }
                title={`${pipe.name}（${pipe.steps.length} 步，右键可删除）`}
                onClick={() => onSelectPipeline(pipe.id)}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setCtxMenu({
                    x: Math.min(event.clientX, window.innerWidth - 170),
                    y: Math.min(event.clientY, window.innerHeight - 100),
                    kind: 'pipeline',
                    pipeline: pipe
                  })
                }}
              >
                <span
                  className="coco-v2-status-dot"
                  data-ready={pipe.projectDir ? 'true' : 'false'}
                />
                <span className="coco-v2-bt-side-item-name">{pipe.name}</span>
                <span className="coco-v2-bt-side-item-meta">{pipe.steps.length}步</span>
              </button>
            ))
          )}
          <button
            type="button"
            className="coco-orca-add-row-btn"
            title="新建常用 Bot 团队"
            aria-label="新建团队"
            onClick={onOpenNewPipelineModal}
          >
            <Plus size={13} strokeWidth={1.8} />
            <span>新建团队</span>
          </button>
        </>
      )}

      {ctxMenu ? (
        <div
          className="coco-v5-ctx-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {ctxMenu.kind === 'group' && ctxMenu.group ? (
            <>
              <button
                type="button"
                className="coco-v5-ctx-item"
                onClick={() => {
                  onSelectGroup(ctxMenu.group!.id)
                  setCtxMenu(null)
                }}
              >
                打开群聊与设置
              </button>
              {onDeleteGroup ? (
                <>
                  <div className="coco-v5-ctx-divider" />
                  <button
                    type="button"
                    className="coco-v5-ctx-item danger"
                    onClick={() => {
                      onDeleteGroup(ctxMenu.group!)
                      setCtxMenu(null)
                    }}
                  >
                    删除这个群聊
                  </button>
                </>
              ) : null}
            </>
          ) : ctxMenu.kind === 'pipeline' && ctxMenu.pipeline ? (
            <>
              <button
                type="button"
                className="coco-v5-ctx-item"
                onClick={() => {
                  onSelectPipeline(ctxMenu.pipeline!.id)
                  setCtxMenu(null)
                }}
              >
                打开团队设置
              </button>
              {onDeletePipeline ? (
                <>
                  <div className="coco-v5-ctx-divider" />
                  <button
                    type="button"
                    className="coco-v5-ctx-item danger"
                    onClick={() => {
                      onDeletePipeline(ctxMenu.pipeline!)
                      setCtxMenu(null)
                    }}
                  >
                    删除这个团队
                  </button>
                </>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
