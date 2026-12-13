import React from 'react'
import { FolderOpen, OctagonX, Plus, SlidersHorizontal } from 'lucide-react'
import type { MultiModelTeamGroup } from '../../../../shared/orchestration/multi-model-team-groups'

export type TeamRoomViewTab = 'chat' | 'overview' | 'memory'

export function CocoTeamNativeManagerShell(props: {
  onBack: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="coco-v2-embedded-surface">
      <div className="coco-v2-compliance-banner">
        <span>正在使用宿主完整多模型协同群管理视图</span>
        <button type="button" className="coco-v2-btn-secondary" onClick={props.onBack}>
          返回协同指挥室
        </button>
      </div>
      {props.children}
    </div>
  )
}

export function CocoTeamEmptyWorkspace(props: {
  onOpenCreate: () => void
  onOpenNativeManager: () => void
}): React.JSX.Element {
  const { onOpenCreate, onOpenNativeManager } = props
  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">多模型协同指挥室</h1>
            <p className="coco-v2-page-subtitle">
              总指挥统一对齐方案并派发代理模型在群内接力汇报，独立记忆库与隔离 Worktree 一镜到底
            </p>
          </div>
          <div className="coco-v2-canvas-actions">
            <button type="button" className="coco-v2-btn-secondary" onClick={onOpenNativeManager}>
              <SlidersHorizontal size={14} />
              <span>完整群管理</span>
            </button>
            <button type="button" className="coco-v2-btn-primary" onClick={onOpenCreate}>
              <Plus size={14} />
              <span>新建协同群组</span>
            </button>
          </div>
        </div>

        <div className="coco-v2-empty-card">
          <h2 className="coco-v2-empty-title">当前暂无多模型协同群组</h2>
          <p className="coco-v2-empty-desc">
            新建群组后即可配置总指挥、只读军师与执行代理，初始化本群独立记忆库（BASELINE.md /
            STATE_LOG.md），并在原位画布直接展开多模型协同群聊。
          </p>
          <div className="coco-v2-empty-actions">
            <button type="button" className="coco-v2-btn-primary" onClick={onOpenCreate}>
              <Plus size={14} />
              <span>新建协同群组</span>
            </button>
            <button type="button" className="coco-v2-btn-secondary" onClick={onOpenNativeManager}>
              打开完整原生群管理
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function CocoTeamRoomTopbar(props: {
  group: MultiModelTeamGroup
  memberCount: number
  isSyncedClean: boolean
  viewTab: TeamRoomViewTab
  canStopAll: boolean
  onSelectTab: (tab: TeamRoomViewTab) => void
  onPickProjectDir: () => void
  onStopAll: () => void
  onOpenNativeManager: () => void
}): React.JSX.Element {
  const {
    group,
    memberCount,
    isSyncedClean,
    viewTab,
    canStopAll,
    onSelectTab,
    onPickProjectDir,
    onStopAll,
    onOpenNativeManager
  } = props
  const maxAutoHops = typeof group.maxAutoHops === 'number' ? group.maxAutoHops : 3

  return (
    <div className="coco-v2-team-topbar">
      <div className="coco-v2-team-topbar-left">
        <span className="coco-v2-status-dot" data-ready={isSyncedClean ? 'true' : 'false'} />
        <h1 className="coco-v2-team-topbar-name">{group.name}</h1>
        <span className="coco-v2-team-topbar-meta">
          · 原位指挥室 · {memberCount} 成员 · 熔断 {maxAutoHops} 轮
        </span>
        <button
          type="button"
          className="coco-v2-tag"
          title={group.projectDir || '点击绑定项目目录'}
          onClick={onPickProjectDir}
        >
          <FolderOpen size={11} />
          <span>{group.projectDir ? group.projectDir.split(/[\\/]/).pop() : '绑定目录'}</span>
        </button>
      </div>

      <div className="coco-v2-team-topbar-right">
        <div className="coco-v2-team-seg" role="tablist" aria-label="协同工作区视图切换">
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'chat'}
            className="coco-v2-team-seg-btn"
            data-active={viewTab === 'chat' ? 'true' : 'false'}
            onClick={() => onSelectTab('chat')}
          >
            指挥群聊
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'overview'}
            className="coco-v2-team-seg-btn"
            data-active={viewTab === 'overview' ? 'true' : 'false'}
            onClick={() => onSelectTab('overview')}
          >
            角色与工作区
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'memory'}
            className="coco-v2-team-seg-btn"
            data-active={viewTab === 'memory' ? 'true' : 'false'}
            onClick={() => onSelectTab('memory')}
          >
            记忆库
          </button>
        </div>

        {viewTab === 'chat' && canStopAll ? (
          <button
            type="button"
            className="coco-v2-btn-secondary"
            title="紧急停止本群全部运行中成员（下一轮不会自动续跑）"
            onClick={onStopAll}
          >
            <OctagonX size={13} />
            <span>停止全部</span>
          </button>
        ) : null}

        <button type="button" className="coco-v2-btn-secondary" onClick={onOpenNativeManager}>
          <SlidersHorizontal size={13} />
          <span>群管理</span>
        </button>
      </div>
    </div>
  )
}
