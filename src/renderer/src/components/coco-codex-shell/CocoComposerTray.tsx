import React from 'react'
import { ArrowUp, ChevronDown, Ellipsis, Folder, Paperclip, Square, X } from 'lucide-react'
import type { CocoAgentEntry, CocoThinkingLevel } from './coco-codex-shell-store'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { ComposerDropdownKind } from './CocoComposerMenus'

export function CocoComposerTray(props: {
  projectName: string
  branchName: string
  currentAgent: CocoAgentEntry
  onOpenPopover: (kind: Exclude<ComposerDropdownKind, null>, target: HTMLElement) => void
}): React.JSX.Element {
  const { projectName, branchName, currentAgent, onOpenPopover } = props
  return (
    <div className="coco-v2-composer-tray">
      <div className="coco-v2-tray-group">
        <button
          type="button"
          className="coco-v2-tray-btn"
          title={`切换项目或分支：${projectName} (${branchName})`}
          onClick={(e) => onOpenPopover('project', e.currentTarget)}
        >
          <Folder size={13} strokeWidth={1.75} />
          <span>{projectName}</span>
          <ChevronDown size={11} />
        </button>
        <button
          type="button"
          className="coco-v2-tray-btn"
          onClick={(e) => onOpenPopover('agent', e.currentTarget)}
        >
          <CocoAgentIcon agent={currentAgent} />
          <span>{currentAgent.name}</span>
          <ChevronDown size={12} />
        </button>
      </div>

      <button
        type="button"
        className="coco-v2-tray-btn"
        title="工作区与快捷工具"
        aria-label="工作区与快捷工具"
        onClick={(e) => onOpenPopover('trayMore', e.currentTarget)}
      >
        <Ellipsis size={14} />
      </button>
    </div>
  )
}

export function CocoComposerAttachments(props: {
  attachedFiles: readonly { name: string; path: string }[]
  onRemove: (path: string) => void
}): React.JSX.Element | null {
  const { attachedFiles, onRemove } = props
  if (attachedFiles.length === 0) {
    return null
  }
  return (
    <div className="coco-v2-msg-actions" style={{ marginBottom: 6 }}>
      {attachedFiles.map((file) => (
        <span key={file.path} className="coco-v2-branch-pill" title={file.path}>
          <Paperclip size={11} />
          <span>{file.name}</span>
          <button
            type="button"
            className="coco-v2-icon-btn"
            style={{ width: 16, height: 16 }}
            aria-label={`移除 ${file.name}`}
            onClick={() => onRemove(file.path)}
          >
            <X size={10} />
          </button>
        </span>
      ))}
    </div>
  )
}

export function CocoComposerRightControls(props: {
  isWebAgent: boolean
  openMenu: ComposerDropdownKind
  currentModelLabel: string
  thinkingLevel: CocoThinkingLevel
  draft: string
  embeddedBridge: NativeChatEmbeddedBridge | null
  onOpenPopover: (kind: Exclude<ComposerDropdownKind, null>, target: HTMLElement) => void
  onSend: () => void
}): React.JSX.Element {
  const {
    isWebAgent,
    openMenu,
    currentModelLabel,
    thinkingLevel,
    draft,
    embeddedBridge,
    onOpenPopover,
    onSend
  } = props
  const canStop = Boolean(embeddedBridge?.isWorking && embeddedBridge.canStop)
  const hasDraft = Boolean(draft.trim())

  return (
    <div className="coco-v2-composer-right">
      {!isWebAgent ? (
        <>
          <button
            type="button"
            className="coco-v2-select-trigger"
            data-open={openMenu === 'model' ? 'true' : 'false'}
            onClick={(e) => onOpenPopover('model', e.currentTarget)}
          >
            <span>{currentModelLabel}</span>
            <ChevronDown size={12} />
          </button>

          <button
            type="button"
            className="coco-v2-select-trigger"
            data-open={openMenu === 'thinking' ? 'true' : 'false'}
            onClick={(e) => onOpenPopover('thinking', e.currentTarget)}
          >
            <span>{thinkingLevel}</span>
            <ChevronDown size={12} />
          </button>
        </>
      ) : null}

      {canStop && hasDraft ? (
        <button
          type="button"
          className="coco-v2-stop-btn"
          title="停止当前生成"
          aria-label="停止当前生成"
          onClick={() => embeddedBridge?.stop()}
        >
          <Square size={11} fill="currentColor" />
        </button>
      ) : null}

      {canStop && !hasDraft ? (
        <button
          type="button"
          className="coco-v2-send-btn coco-v2-send-btn-stop"
          title="停止当前生成"
          aria-label="停止当前生成"
          onClick={() => embeddedBridge?.stop()}
        >
          <Square size={12} fill="currentColor" />
        </button>
      ) : (
        <button
          type="button"
          className="coco-v2-send-btn"
          title={embeddedBridge ? '发送消息到当前对话' : '发送并开始对话'}
          aria-label="发送消息"
          disabled={!hasDraft}
          onClick={onSend}
        >
          <ArrowUp size={15} strokeWidth={2.2} />
        </button>
      )}
    </div>
  )
}
