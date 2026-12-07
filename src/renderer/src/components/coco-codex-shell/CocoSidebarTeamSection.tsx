import React from 'react'
import { Plus } from 'lucide-react'
import type { MultiModelTeamWorkspaceState } from '../../../../shared/orchestration/multi-model-team-groups'

function formatProjectDirShortName(projectDir: string | null): string {
  if (!projectDir) {
    return '全局'
  }
  const trimmed = projectDir.replace(/[\\/]+$/, '')
  const segments = trimmed.split(/[\\/]/)
  return segments.at(-1) || projectDir
}

export function CocoSidebarTeamSection(props: {
  workspace: MultiModelTeamWorkspaceState
  onOpenNewTeamModal: () => void
  onSelectGroup: (groupId: string) => void
}): React.JSX.Element {
  const { workspace, onOpenNewTeamModal, onSelectGroup } = props

  return (
    <>
      <button type="button" className="coco-v2-add-agent-btn" onClick={onOpenNewTeamModal}>
        <Plus size={14} strokeWidth={1.8} />
        <span>新建协同群组</span>
      </button>
      <div className="coco-v2-section-label">
        <span>协同群组</span>
        <span>{workspace.groups.length}</span>
      </div>
      {workspace.groups.length === 0 ? (
        <div className="coco-v2-popover-note">当前暂无协同群组，点击上方按钮新建。</div>
      ) : (
        workspace.groups.map((group) => (
          <button
            key={group.id}
            type="button"
            className="coco-v2-list-item"
            data-active={group.id === workspace.activeGroupId ? 'true' : 'false'}
            onClick={() => onSelectGroup(group.id)}
          >
            <span className="coco-v2-item-title">{group.name}</span>
            <span className="coco-v2-item-meta">{formatProjectDirShortName(group.projectDir)}</span>
          </button>
        ))
      )}
    </>
  )
}
