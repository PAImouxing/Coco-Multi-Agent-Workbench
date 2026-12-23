import type React from 'react'
import { Plus, ShieldCheck, Zap } from 'lucide-react'
import {
  GEMINI_DESKTOP_BRIDGE_MAX_CHARS,
  type GeminiDesktopUiMode
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { CocoComposerRightControls } from './CocoComposerTray'
import type { ComposerDropdownKind } from './CocoComposerMenus'
import { CocoComposerMetricsStrip, type CocoQuotaPopoverTab } from './CocoQuotaPopoverContent'
import {
  CocoGeminiDesktopFooterBar,
  CocoGeminiDesktopLeftControls
} from './CocoGeminiDesktopComposerControls'
import type { CocoCodexComposerProps } from './coco-composer-gemini-view'
import type { useCocoComposerModelOptions } from './use-coco-composer-fast-mode'

type MetricsStripProps = React.ComponentProps<typeof CocoComposerMetricsStrip>

export type CocoCodexComposerFooterProps = {
  composerProps: CocoCodexComposerProps
  modelOpts: ReturnType<typeof useCocoComposerModelOptions>
  isGeminiDesktopBridge: boolean
  isApiAgent: boolean
  geminiDesktopUiMode: GeminiDesktopUiMode
  deepResearchEnabled: boolean
  bridgeTextareaDisabled: boolean
  bridgeSendDisabled: boolean
  bridgeSendTitle?: string
  bridgeTotalChars?: number
  hasGeminiTextAttachments: boolean
  geminiDesktopConsentAccepted: boolean
  openMenu: ComposerDropdownKind
  draft: string
  onPickGeminiTextFiles: () => void
  onPickLocalFiles: () => void
  onOpenPopover: (
    kind: Exclude<ComposerDropdownKind, null>,
    target: HTMLElement,
    nextQuotaTab?: CocoQuotaPopoverTab
  ) => void
  onSend: () => void
  contextChip: MetricsStripProps['contextChip']
  limitLabel: MetricsStripProps['limitLabel']
  activeQuotaTab: CocoQuotaPopoverTab | null
}

export function CocoCodexComposerFooter(props: CocoCodexComposerFooterProps): React.JSX.Element {
  const { composerProps, modelOpts } = props
  return (
    <>
      <div className="coco-v2-composer-footer">
        <div className="coco-v2-composer-left">
          {props.isGeminiDesktopBridge ? (
            <CocoGeminiDesktopLeftControls
              uiMode={props.geminiDesktopUiMode}
              deepResearchEnabled={props.deepResearchEnabled}
              loadingControls={composerProps.geminiDesktopLoadingControls}
              isStreaming={Boolean(composerProps.geminiDesktopStreaming)}
              disabled={props.bridgeTextareaDisabled}
              onPickTextFiles={props.onPickGeminiTextFiles}
              onSetMode={(mode) => composerProps.onSetGeminiDesktopMode?.(mode)}
              onToggleDeepResearch={() => composerProps.onToggleGeminiDesktopDeepResearch?.()}
              onOpenOfficialApp={() => composerProps.onOpenOfficialGeminiDesktop?.()}
            />
          ) : !props.isApiAgent ? (
            <>
              <button
                type="button"
                className="coco-v2-icon-btn"
                title="附加本地文件真实路径"
                aria-label="附加文件"
                onClick={props.onPickLocalFiles}
              >
                <Plus size={15} />
              </button>

              <button
                type="button"
                className="coco-v2-select-trigger"
                onClick={modelOpts.handleTogglePermissionMode}
                title="点击切换执行审批模式（确认后执行 / 自动执行）"
              >
                {modelOpts.permissionMode === 'approve' ? (
                  <ShieldCheck size={13} />
                ) : (
                  <Zap size={13} />
                )}
                <span>{modelOpts.permissionMode === 'approve' ? '帮我批准' : '自动执行'}</span>
              </button>
            </>
          ) : null}
        </div>

        <CocoComposerRightControls
          isWebAgent={false}
          isGeminiDesktopBridge={props.isGeminiDesktopBridge}
          desktopBridgeMaxChars={GEMINI_DESKTOP_BRIDGE_MAX_CHARS}
          desktopBridgeTotalChars={props.bridgeTotalChars}
          desktopBridgeHasTextAttachments={props.hasGeminiTextAttachments}
          desktopBridgeSendDisabled={props.bridgeSendDisabled}
          desktopBridgeSendLabel={props.bridgeSendTitle}
          geminiDesktopControls={composerProps.geminiDesktopControls}
          geminiDesktopDetectedModel={composerProps.geminiDesktopStatus?.lastHealth?.detectedModel}
          geminiDesktopLoadingControls={composerProps.geminiDesktopLoadingControls}
          onRefreshGeminiDesktopControls={composerProps.onRefreshGeminiDesktopControls}
          onSelectGeminiDesktopModel={composerProps.onSelectGeminiDesktopModel}
          openMenu={props.openMenu}
          currentModelLabel={modelOpts.currentModelLabel}
          supportsEffort={modelOpts.supportsEffort}
          thinkingLabel={modelOpts.effectiveThinkingLabel}
          effortSettable={modelOpts.effortSettable}
          effortDisabledReason={modelOpts.effortDisabledReason}
          fastModeSupported={modelOpts.fastModeSupported}
          fastModeSettable={modelOpts.fastModeSettable}
          fastModeDisabledReason={modelOpts.fastModeDisabledReason}
          fastModeActive={modelOpts.fastModeEnabled}
          onToggleFastMode={modelOpts.handleToggleFastMode}
          draft={props.draft}
          embeddedBridge={composerProps.embeddedBridge ?? null}
          isApiStreaming={
            composerProps.isApiStreaming || Boolean(composerProps.geminiDesktopStreaming)
          }
          onStopApiStream={composerProps.onStopApiStream}
          onOpenPopover={(kind, target) => props.onOpenPopover(kind, target)}
          onSend={props.onSend}
        />
      </div>

      <div className="coco-orca-composer-telemetry-row">
        {props.isGeminiDesktopBridge ? (
          <CocoGeminiDesktopFooterBar
            status={composerProps.geminiDesktopStatus}
            uiMode={props.geminiDesktopUiMode}
            consentAccepted={props.geminiDesktopConsentAccepted}
            limitLabel={props.limitLabel}
            activeQuotaTab={props.activeQuotaTab}
            onOpenQuotaPopover={(target) => props.onOpenPopover('quota', target, 'quota')}
            onOpenHealthModal={composerProps.onOpenGeminiDesktopHealthModal}
          />
        ) : (
          <CocoComposerMetricsStrip
            contextChip={props.contextChip}
            limitLabel={props.limitLabel}
            activeOpenTab={props.activeQuotaTab}
            onToggleTab={(tab, target) => props.onOpenPopover('quota', target, tab)}
          />
        )}
      </div>
    </>
  )
}
