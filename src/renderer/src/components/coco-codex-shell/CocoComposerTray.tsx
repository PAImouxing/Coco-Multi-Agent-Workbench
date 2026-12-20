import React from 'react'
import { ArrowUp, ChevronDown, Ellipsis, Folder, Paperclip, Square, X, Zap } from 'lucide-react'
import type { GeminiDesktopControlsSnapshot } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { GeminiDesktopSelectModelParams } from '../../../../preload/api/agent-accounts/gemini-desktop-bridge'
import type { CocoAgentEntry } from './coco-codex-shell-store'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { ComposerDropdownKind } from './CocoComposerMenus'
import { CocoGeminiDesktopModelPicker } from './CocoGeminiDesktopComposerControls'
import { getIntlLocale } from '@/i18n/i18n'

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
  isGeminiDesktopBridge?: boolean
  desktopBridgeMaxChars?: number
  desktopBridgeTotalChars?: number
  desktopBridgeHasTextAttachments?: boolean
  desktopBridgeSendDisabled?: boolean
  desktopBridgeSendLabel?: string
  geminiDesktopControls?: GeminiDesktopControlsSnapshot | null
  geminiDesktopDetectedModel?: string | null
  geminiDesktopLoadingControls?: boolean
  onRefreshGeminiDesktopControls?: () => void
  onSelectGeminiDesktopModel?: (params: GeminiDesktopSelectModelParams) => void
  openMenu: ComposerDropdownKind
  currentModelLabel: string
  supportsEffort: boolean
  thinkingLabel: string | null
  effortSettable?: boolean
  effortDisabledReason?: string
  fastModeSupported?: boolean
  fastModeSettable?: boolean
  fastModeDisabledReason?: string
  fastModeActive?: boolean
  onToggleFastMode?: () => void | Promise<void>
  draft: string
  embeddedBridge: NativeChatEmbeddedBridge | null
  isApiStreaming?: boolean
  onStopApiStream?: () => void
  onOpenPopover: (kind: Exclude<ComposerDropdownKind, null>, target: HTMLElement) => void
  onSend: () => void
}): React.JSX.Element {
  const {
    isWebAgent,
    isGeminiDesktopBridge = false,
    desktopBridgeMaxChars = 8_000,
    desktopBridgeTotalChars,
    desktopBridgeHasTextAttachments = false,
    desktopBridgeSendDisabled = false,
    desktopBridgeSendLabel,
    geminiDesktopControls = null,
    geminiDesktopDetectedModel = null,
    geminiDesktopLoadingControls = false,
    onRefreshGeminiDesktopControls,
    onSelectGeminiDesktopModel,
    openMenu,
    currentModelLabel,
    supportsEffort,
    thinkingLabel,
    effortSettable = true,
    effortDisabledReason,
    fastModeSupported = false,
    fastModeSettable = true,
    fastModeDisabledReason,
    fastModeActive = false,
    onToggleFastMode,
    draft,
    embeddedBridge,
    isApiStreaming = false,
    onStopApiStream,
    onOpenPopover,
    onSend
  } = props
  const canStop = Boolean((embeddedBridge?.isWorking && embeddedBridge.canStop) || isApiStreaming)
  const hasDraft =
    Boolean(draft.trim()) || (isGeminiDesktopBridge && desktopBridgeHasTextAttachments)
  const charCount =
    isGeminiDesktopBridge && typeof desktopBridgeTotalChars === 'number'
      ? desktopBridgeTotalChars
      : draft.length
  const overBridgeLimit = isGeminiDesktopBridge && charCount > desktopBridgeMaxChars
  const handleStop = (): void => {
    if (isApiStreaming) {
      onStopApiStream?.()
      return
    }
    embeddedBridge?.stop()
  }

  return (
    <div className="coco-v2-composer-right">
      {isGeminiDesktopBridge ? (
        <>
          <span
            className={
              overBridgeLimit
                ? 'coco-gemini-char-count coco-gemini-char-count-over'
                : 'coco-gemini-char-count'
            }
            data-testid="gemini-desktop-char-count"
          >
            {charCount} / {desktopBridgeMaxChars.toLocaleString(getIntlLocale())}
          </span>
          <CocoGeminiDesktopModelPicker
            controls={geminiDesktopControls}
            detectedModel={geminiDesktopDetectedModel}
            loadingControls={geminiDesktopLoadingControls}
            disabled={isApiStreaming}
            onRefreshControls={onRefreshGeminiDesktopControls}
            onSelectModel={onSelectGeminiDesktopModel}
          />
        </>
      ) : null}

      {!isWebAgent && !isGeminiDesktopBridge ? (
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

          {supportsEffort && thinkingLabel ? (
            <button
              type="button"
              className="coco-v2-select-trigger"
              data-open={openMenu === 'thinking' ? 'true' : 'false'}
              title={
                !effortSettable && effortDisabledReason
                  ? `思考深度（${effortDisabledReason}）`
                  : fastModeActive
                    ? '思考深度（极速模式已开启）'
                    : '思考深度'
              }
              onClick={(e) => onOpenPopover('thinking', e.currentTarget)}
            >
              <span>{thinkingLabel}</span>
              <ChevronDown size={12} />
            </button>
          ) : fastModeSupported ? (
            <button
              type="button"
              className="coco-v2-fast-toggle"
              aria-pressed={fastModeActive}
              aria-label="极速模式"
              disabled={!fastModeSettable}
              data-active={fastModeActive ? 'true' : 'false'}
              title={
                fastModeSettable
                  ? '官方优先极速通道，回复更快但额度消耗更高'
                  : fastModeDisabledReason || '当前会话暂不可切换极速模式'
              }
              onClick={() => void onToggleFastMode?.()}
            >
              <Zap size={12} />
            </button>
          ) : null}
        </>
      ) : null}

      {canStop && hasDraft ? (
        <button
          type="button"
          className="coco-v2-stop-btn"
          title="停止当前生成"
          aria-label="停止当前生成"
          onClick={handleStop}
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
          onClick={handleStop}
        >
          <Square size={12} fill="currentColor" />
        </button>
      ) : (
        <button
          type="button"
          className="coco-v2-send-btn"
          title={
            desktopBridgeSendLabel || (embeddedBridge ? '发送消息到当前对话' : '发送并开始对话')
          }
          aria-label="发送消息"
          disabled={!hasDraft || isApiStreaming || overBridgeLimit || desktopBridgeSendDisabled}
          onClick={onSend}
        >
          <ArrowUp size={15} strokeWidth={2.2} />
        </button>
      )}
    </div>
  )
}
