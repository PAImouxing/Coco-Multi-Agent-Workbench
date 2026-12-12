import React, { useEffect, useState } from 'react'
import { FileDiff, Lock, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { runWithFinally } from './coco-async-finally'
import type {
  MultiModelTeamGroup,
  TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import { resolveManagedBotShortName } from '../../../../shared/orchestration/team-group-native-room-types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { botHostTarget } from '@/lib/bot-hosts'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import { CocoBotAvatar } from './CocoBotAvatar'

export function CocoTeamCommandBar(props: {
  group: MultiModelTeamGroup
  members: readonly TeamBotEmployee[]
  baselineSummary: string | null
  dirtyFileCount: number
  onOpenMemory: () => void
  onOpenDiff: () => void
  onSelectMember: (memberId: string) => void
  onOpenOverview: () => void
}): React.JSX.Element {
  const {
    group,
    members,
    baselineSummary,
    dirtyFileCount,
    onOpenMemory,
    onOpenDiff,
    onSelectMember,
    onOpenOverview
  } = props
  const [resettingBotId, setResettingBotId] = useState<string | null>(null)
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null)

  useEffect(() => {
    if (!confirmResetId) {
      return undefined
    }
    const timer = window.setTimeout(() => setConfirmResetId(null), 3000)
    return () => window.clearTimeout(timer)
  }, [confirmResetId])

  const handleResetMember = async (emp: TeamBotEmployee): Promise<void> => {
    if (confirmResetId !== emp.id) {
      setConfirmResetId(emp.id)
      return
    }
    setConfirmResetId(null)
    const botId = emp.managedNativeBotId || emp.nativeBotId
    if (!group.nativeBotGroupId || !botId) {
      toast.info('该成员尚未同步至原生群聊，先同步群规范后再试。')
      return
    }
    setResettingBotId(emp.id)
    await runWithFinally(
      async () => {
        try {
          await callRuntimeRpc(botHostTarget(LOCAL_EXECUTION_HOST_ID), 'bots.groups.resetMember', {
            groupId: group.nativeBotGroupId,
            botId,
            handoffSummary: baselineSummary || undefined
          })
          await refreshBotHostGroups(LOCAL_EXECUTION_HOST_ID).catch(() => {})
          toast.success(
            `已为 ${resolveManagedBotShortName(emp.name, emp.agentId)} 换新会话（其余成员保留记忆）`
          )
        } catch (error) {
          toast.error(`换新会话失败：${error instanceof Error ? error.message : String(error)}`)
        }
      },
      () => setResettingBotId(null)
    )
  }

  return (
    <div className="coco-v2-team-cmd-strip">
      <div className="coco-v2-team-cmd-anchors">
        <button
          type="button"
          className="coco-v2-team-anchor-pill"
          title="查看或编辑本群 BASELINE.md 决策基线"
          onClick={onOpenMemory}
        >
          <span className="coco-v2-team-anchor-label">决策基线</span>
          <span className="coco-v2-team-anchor-text">
            {baselineSummary || '点击初始化或编辑本群 BASELINE.md'}
          </span>
        </button>
        <button
          type="button"
          className="coco-v2-team-anchor-pill"
          title="打开当前绑定工作区 Diff 面板"
          onClick={onOpenDiff}
        >
          <FileDiff size={12} />
          <span>{dirtyFileCount > 0 ? `Diff · ${dirtyFileCount} 处变更` : '查看 Diff'}</span>
        </button>
      </div>

      <div className="coco-v2-team-member-pills">
        {members.slice(0, 4).map((emp) => {
          const shortName = resolveManagedBotShortName(emp.name, emp.agentId)
          const roleLabel =
            emp.coreRole === 'commander' ? '总管' : emp.readOnly ? '只读·审批' : '可写'
          const isBusy = resettingBotId === emp.id
          const isConfirming = confirmResetId === emp.id
          return (
            <div key={emp.id} className="coco-v2-team-member-chip">
              <button
                type="button"
                className="coco-v2-team-member-pill"
                title={`点击查看或调整 ${shortName} 的模型与权限设定`}
                onClick={() => onSelectMember(emp.id)}
              >
                <CocoBotAvatar
                  avatar={emp.avatar}
                  agentId={emp.agentId}
                  name={emp.name}
                  size={14}
                />
                <span>{shortName}</span>
                <span
                  className="coco-v2-team-perm-tag"
                  data-readonly={emp.readOnly ? 'true' : 'false'}
                >
                  {emp.readOnly ? <Lock size={10} /> : null}
                  <span>{roleLabel}</span>
                </span>
              </button>
              <button
                type="button"
                className="coco-v2-team-member-reset-btn"
                data-confirming={isConfirming ? 'true' : 'false'}
                disabled={isBusy}
                title={
                  isConfirming
                    ? `再次点击确认清空 ${shortName} 当前上下文并换新会话（其余成员保留记忆）`
                    : `为 ${shortName} 单独换新会话（需二次点击确认）`
                }
                onClick={() => void handleResetMember(emp)}
              >
                <RotateCcw size={10} className="coco-v2-team-reset-icon" />
                {isConfirming ? <span>确认换新</span> : null}
              </button>
            </div>
          )
        })}
        {members.length > 4 ? (
          <button
            type="button"
            className="coco-v2-team-member-more"
            title="前往概览查看全部群成员"
            onClick={onOpenOverview}
          >
            +{members.length - 4}
          </button>
        ) : null}
      </div>
    </div>
  )
}
