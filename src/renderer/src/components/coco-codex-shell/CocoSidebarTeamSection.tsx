import React, { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import type {
  MultiModelTeamGroup,
  MultiModelTeamWorkspaceState,
  TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import { CocoAgentIconById } from './CocoAgentIcons'
import { CocoBotAvatar } from './CocoBotAvatar'
import { COCO_TEAM_COMMANDER_FALLBACK_ID } from './coco-codex-shell-types'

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
  selectedMemberId: string | null
  onOpenNewTeamModal: () => void
  onSelectGroup: (groupId: string) => void
  onSelectMember: (groupId: string, memberId: string) => void
  onOpenAddBotModal: (group: MultiModelTeamGroup) => void
}): React.JSX.Element {
  const {
    workspace,
    selectedMemberId,
    onOpenNewTeamModal,
    onSelectGroup,
    onSelectMember,
    onOpenAddBotModal
  } = props
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    workspace.activeGroupId ? { [workspace.activeGroupId]: true } : {}
  )

  useEffect(() => {
    if (!workspace.activeGroupId) {
      return
    }
    setExpandedIds((prev) =>
      prev[workspace.activeGroupId] ? prev : { ...prev, [workspace.activeGroupId]: true }
    )
  }, [workspace.activeGroupId])

  const employeeMap = new Map(workspace.employees.map((emp) => [emp.id, emp]))

  const toggleGroup = (groupId: string): void => {
    setExpandedIds((prev) => ({ ...prev, [groupId]: !prev[groupId] }))
  }

  return (
    <>
      <button type="button" className="coco-v2-add-agent-btn" onClick={onOpenNewTeamModal}>
        <Plus size={14} strokeWidth={1.8} />
        <span>新建协同群组</span>
      </button>
      <div className="coco-v2-section-label">
        <span>多 Bot 协同群组</span>
        <span>{workspace.groups.length}</span>
      </div>
      {workspace.groups.length === 0 ? (
        <div className="coco-v2-popover-note">当前暂无协同群组，点击上方按钮新建。</div>
      ) : (
        workspace.groups.map((group) => {
          const isSelected = group.id === workspace.activeGroupId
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
                title="点击查看或修改群设置"
                onClick={() => {
                  onSelectGroup(group.id)
                  setExpandedIds((prev) => ({ ...prev, [group.id]: true }))
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectGroup(group.id)
                    setExpandedIds((prev) => ({ ...prev, [group.id]: true }))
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
                <span className="coco-v2-bot-tree-count">{Math.max(1, members.length)}</span>
              </div>

              {isOpen ? (
                <div className="coco-v2-bot-tree-children">
                  <button
                    type="button"
                    className="coco-v2-bot-tree-member"
                    data-active={
                      isSelected && selectedMemberId === commanderTargetId ? 'true' : 'false'
                    }
                    title="总协调主管：点击打开群员设置"
                    onClick={() => onSelectMember(group.id, commanderTargetId)}
                  >
                    {commanderMember ? (
                      <CocoBotAvatar
                        avatar={commanderMember.avatar}
                        agentId={commanderMember.agentId}
                        name={commanderMember.name}
                        size={15}
                      />
                    ) : (
                      <CocoAgentIconById agentId={group.commanderAgent} size={14} />
                    )}
                    <span className="coco-v2-bot-tree-member-name">
                      {commanderMember
                        ? commanderMember.name.split(' · ')[0]
                        : group.commanderAgent}
                    </span>
                    <span className="coco-v2-bot-tree-member-tag">总管</span>
                  </button>

                  {nonCommanderMembers.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className="coco-v2-bot-tree-member"
                      data-active={isSelected && selectedMemberId === member.id ? 'true' : 'false'}
                      title={`${member.name} — ${member.roleTitle}（点击打开群员设置）`}
                      onClick={() => onSelectMember(group.id, member.id)}
                    >
                      <CocoBotAvatar
                        avatar={member.avatar}
                        agentId={member.agentId}
                        name={member.name}
                        size={15}
                      />
                      <span className="coco-v2-bot-tree-member-name">
                        {member.name.split(' · ')[0]}
                      </span>
                      <span className="coco-v2-bot-tree-member-tag">
                        {resolveMemberShortTag(member)}
                      </span>
                    </button>
                  ))}

                  <button
                    type="button"
                    className="coco-v2-bot-tree-add"
                    onClick={() => onOpenAddBotModal(group)}
                  >
                    <Plus size={12} />
                    <span>添加 Bot</span>
                  </button>
                </div>
              ) : null}
            </div>
          )
        })
      )}
    </>
  )
}
