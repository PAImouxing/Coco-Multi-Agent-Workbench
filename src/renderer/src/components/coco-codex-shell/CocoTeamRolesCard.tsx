import React from 'react'
import { Check, ChevronDown, Loader2 } from 'lucide-react'
import type {
  MultiModelTeamGroup,
  TeamCoreRole
} from '../../../../shared/orchestration/multi-model-team-groups'
import { formatTeamRoleMeta } from './coco-team-room-helper'
import { CocoAgentIconById } from './CocoAgentIcons'

export function CocoTeamRolesCard(props: {
  group: MultiModelTeamGroup
  isSynced: boolean
  isDirty: boolean
  busy: boolean
  agentLabelMap: ReadonlyMap<string, string>
  onSync: () => void
  onOpenRolePicker: (role: TeamCoreRole, anchor: HTMLElement) => void
}): React.JSX.Element {
  const { group, isSynced, isDirty, busy, agentLabelMap, onSync, onOpenRolePicker } = props
  const roleCards: {
    key: TeamCoreRole
    title: string
    badge: string
    agentId: string
    meta: string
  }[] = [
    {
      key: 'commander',
      title: '总指挥',
      badge: '唯一入口',
      agentId: group.commanderAgent,
      meta: formatTeamRoleMeta({ modelId: group.commanderModelId, effort: group.commanderEffort })
    },
    {
      key: 'advisor',
      title: '军师顾问',
      badge: '只读审查',
      agentId: group.advisorAgent,
      meta: formatTeamRoleMeta({ modelId: group.advisorModelId, effort: group.advisorEffort })
    },
    {
      key: 'executor',
      title: '硬核执行',
      badge: '独立落地',
      agentId: group.executorAgent,
      meta: formatTeamRoleMeta({ modelId: group.executorModelId, effort: group.executorEffort })
    }
  ]

  return (
    <section className="coco-v2-section-card">
      <div className="coco-v2-section-head">
        <div className="coco-v2-section-head-left">
          <span>本群核心角色（点击槽位切换真实代理）</span>
        </div>
        <div className="coco-v2-canvas-actions">
          {!isSynced || isDirty ? (
            <button
              type="button"
              className="coco-v2-btn-primary coco-v2-btn-compact"
              disabled={busy}
              onClick={onSync}
            >
              {busy ? <Loader2 size={12} /> : <Check size={12} />}
              <span>保存并同步群规范</span>
            </button>
          ) : (
            <span className="coco-v2-item-meta">群规范已同步至本机技能</span>
          )}
        </div>
      </div>
      <div className="coco-v2-section-body">
        <div className="coco-v2-grid-3">
          {roleCards.map((item) => (
            <button
              key={item.key}
              type="button"
              className="coco-v2-role-slot"
              onClick={(event) => onOpenRolePicker(item.key, event.currentTarget)}
            >
              <div className="coco-v2-role-slot-head">
                <span>{item.title}</span>
                <span className="coco-v2-tag">{item.badge}</span>
              </div>
              <div className="coco-v2-role-slot-agent">
                <span className="coco-v2-item-main">
                  <CocoAgentIconById agentId={item.agentId} size={14} />
                  <span>{agentLabelMap.get(item.agentId) ?? item.agentId}</span>
                </span>
                <ChevronDown size={13} />
              </div>
              <div className="coco-v2-role-slot-meta">{item.meta}</div>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
