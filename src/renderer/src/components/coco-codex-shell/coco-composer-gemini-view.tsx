import type React from 'react'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import type {
  GeminiDesktopControlsSnapshot,
  GeminiDesktopInteractiveCard,
  GeminiDesktopInteractiveCardActionKind,
  GeminiDesktopStatusSnapshot,
  GeminiDesktopUiMode
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { GeminiDesktopSelectModelParams } from '../../../../preload/api/agent-accounts/gemini-desktop-bridge'
import {
  CocoGeminiDesktopStatusBar,
  CocoGeminiInteractiveCards,
  CocoGeminiSlowAndErrorBar
} from './CocoGeminiChannelControls'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'
import type { CocoGeminiChannel } from './coco-gemini-channels'
import type { useCocoGeminiDesktopBridge } from './use-coco-gemini-desktop-bridge'

export type CocoCodexComposerProps = {
  currentAgent: CocoAgentEntry
  projectName: string
  branchName: string
  worktreeId?: string
  embeddedBridge?: NativeChatEmbeddedBridge | null
  isApiStreaming?: boolean
  geminiErrorText?: string | null
  geminiDesktopStatus?: GeminiDesktopStatusSnapshot | null
  geminiDesktopCheckingHealth?: boolean
  geminiDesktopStreaming?: boolean
  geminiDesktopCooldownSec?: number
  geminiDesktopElapsedSec?: number
  geminiDesktopUnknownSend?: boolean
  geminiDesktopControls?: GeminiDesktopControlsSnapshot | null
  geminiDesktopLoadingControls?: boolean
  geminiDesktopInteractiveCards?: readonly GeminiDesktopInteractiveCard[]
  onRefreshGeminiDesktopControls?: () => void
  onSelectGeminiDesktopModel?: (params: GeminiDesktopSelectModelParams) => void
  onSetGeminiDesktopMode?: (mode: GeminiDesktopUiMode) => void
  onToggleGeminiDesktopDeepResearch?: () => void
  onClickGeminiDesktopCardAction?: (params: {
    cardFingerprint: string
    buttonName: string
    actionKind?: GeminiDesktopInteractiveCardActionKind
    customInputText?: string
  }) => Promise<void>
  onOpenOfficialGeminiDesktop?: () => void
  onOpenGeminiDesktopRiskModal?: () => void
  onOpenGeminiDesktopHealthModal?: () => void
  onRecheckGeminiDesktopHealth?: () => void
  onRevokeGeminiDesktopConsent?: () => void
  onStopApiStream?: () => void
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onOpenPreview: () => void
  onUserMessageSent: (sessionKey: string, baselineId: string, prompt: string) => void
  workDir: string
  onExecuteAgentPrompt: (
    agent: CocoAgentEntry,
    prompt: string,
    session: CocoRecentSession | null,
    options?: { onRestoreDraft?: () => void }
  ) => boolean | void
}

export type CocoChatSendProps = Pick<
  CocoCodexComposerProps,
  | 'projectName'
  | 'branchName'
  | 'worktreeId'
  | 'embeddedBridge'
  | 'onOpenTerminal'
  | 'onOpenDiff'
  | 'onOpenPreview'
  | 'onUserMessageSent'
  | 'workDir'
  | 'onExecuteAgentPrompt'
>

export type CocoComposerGeminiViewState = {
  isGeminiDesktopBridge: boolean
  isPlainTextOnlyChannel: boolean
  textareaDisabled: boolean
  sendDisabled: boolean
  sendTitle?: string
  placeholder: string
}

export function resolveCocoComposerGeminiViewState(params: {
  isGeminiAgent: boolean
  isGeminiDesktopAgent?: boolean
  geminiChannel: CocoGeminiChannel
  isApiAgent: boolean
  status?: GeminiDesktopStatusSnapshot | null
  streaming?: boolean
  cooldownSec?: number
}): CocoComposerGeminiViewState {
  const isGeminiDesktopBridge =
    Boolean(params.isGeminiDesktopAgent) ||
    (params.isGeminiAgent && params.geminiChannel === 'desktop-bridge')
  const isPlainTextOnlyChannel = params.isApiAgent || isGeminiDesktopBridge
  const barState = params.status?.barState ?? 'ready'
  const blockedOrExhausted =
    isGeminiDesktopBridge && (barState === 'tripped_or_not_ready' || barState === 'unconsented')
  const cooldownSec = params.cooldownSec ?? 0
  const textareaDisabled =
    isGeminiDesktopBridge && (Boolean(params.streaming) || blockedOrExhausted)
  const sendDisabled = isGeminiDesktopBridge && (blockedOrExhausted || cooldownSec > 0)
  const sendTitle = !isGeminiDesktopBridge
    ? undefined
    : cooldownSec > 0
      ? `提交冷却中，还剩 ${cooldownSec} 秒`
      : blockedOrExhausted
        ? '当前网页端桥接未就绪或已熔断，请先按提示处理'
        : '通过独立隔离通道发送到官方 Gemini 网页端'
  const placeholder = isGeminiDesktopBridge
    ? params.streaming
      ? '网页端后台生成回复中，当前会话全应用单飞锁定…'
      : blockedOrExhausted
        ? '桥接已熔断或未就绪，请先按上方体检指引排查后点击「重新检查」…'
        : cooldownSec > 0
          ? '冷却中仍可继续编写草稿（≤ 8,000 字），冷却结束即可手动发送…'
          : '向 Gemini 网页端发送消息（Enter 发送，Shift + Enter 换行）'
    : params.isApiAgent
      ? '输入消息，Enter 发送，Shift + Enter 换行'
      : '随心输入，输入 / 唤出本机技能，Enter 发送，Shift + Enter 换行'
  return {
    isGeminiDesktopBridge,
    isPlainTextOnlyChannel,
    textareaDisabled,
    sendDisabled,
    sendTitle,
    placeholder
  }
}

export function CocoComposerGeminiHeaderBar(props: {
  composerProps: CocoCodexComposerProps
  isGeminiAgent: boolean
  isGeminiDesktopBridge: boolean
  geminiChannel: CocoGeminiChannel
  geminiErrorText: string | null
  hasGeminiApiToken: boolean
  consentAccepted: boolean
  cooldownSec?: number
  onOpenApiTokenSettings: () => void
}): React.JSX.Element | null {
  const { composerProps: cp } = props
  if (props.isGeminiDesktopBridge) {
    return (
      <>
        <CocoGeminiDesktopStatusBar
          status={cp.geminiDesktopStatus ?? null}
          consentAccepted={props.consentAccepted}
          checkingHealth={Boolean(cp.geminiDesktopCheckingHealth)}
          isStreaming={Boolean(cp.geminiDesktopStreaming)}
          cooldownRemainingSec={props.cooldownSec ?? 0}
          elapsedSec={cp.geminiDesktopElapsedSec ?? 0}
          unknownSendResult={Boolean(cp.geminiDesktopUnknownSend)}
          onOpenRiskModal={() => cp.onOpenGeminiDesktopRiskModal?.()}
          onOpenHealthModal={() => cp.onOpenGeminiDesktopHealthModal?.()}
          onRecheck={() => cp.onRecheckGeminiDesktopHealth?.()}
          onRevokeConsent={() => cp.onRevokeGeminiDesktopConsent?.()}
          onStopGeneration={() => cp.onStopApiStream?.()}
          onOpenOfficialApp={cp.onOpenOfficialGeminiDesktop}
        />
        {props.consentAccepted ? (
          <CocoGeminiInteractiveCards
            cards={
              cp.geminiDesktopStatus?.lastHealth?.pageView === 'non_chat_page'
                ? []
                : (cp.geminiDesktopInteractiveCards ?? [])
            }
            pageView={cp.geminiDesktopStatus?.lastHealth?.pageView}
            safetyState={cp.geminiDesktopStatus?.lastHealth?.safetyState}
            circuitReason={cp.geminiDesktopStatus?.circuit.reasonCode}
            circuitMessage={cp.geminiDesktopStatus?.circuit.message}
            onClickCardAction={cp.onClickGeminiDesktopCardAction ?? (async () => {})}
            onOpenOfficialApp={() => cp.onOpenOfficialGeminiDesktop?.()}
            onRecheck={cp.onRecheckGeminiDesktopHealth}
          />
        ) : null}
      </>
    )
  }
  if (props.isGeminiAgent) {
    return (
      <CocoGeminiSlowAndErrorBar
        channel={props.geminiChannel}
        errorText={props.geminiErrorText}
        hasGeminiApiToken={props.hasGeminiApiToken}
        onOpenApiTokenSettings={props.onOpenApiTokenSettings}
      />
    )
  }
  return null
}

export function buildGeminiDesktopComposerProps(params: {
  bridge: ReturnType<typeof useCocoGeminiDesktopBridge>
  activeSessionId: string | null
  unknownSend: boolean
  onOpenRiskModal: () => void
  onOpenHealthModal: () => void
  onRevokeConsent: () => void
}): Pick<
  CocoCodexComposerProps,
  | 'geminiDesktopStatus'
  | 'geminiDesktopCheckingHealth'
  | 'geminiDesktopStreaming'
  | 'geminiDesktopCooldownSec'
  | 'geminiDesktopElapsedSec'
  | 'geminiDesktopUnknownSend'
  | 'geminiDesktopControls'
  | 'geminiDesktopLoadingControls'
  | 'geminiDesktopInteractiveCards'
  | 'onRefreshGeminiDesktopControls'
  | 'onSelectGeminiDesktopModel'
  | 'onSetGeminiDesktopMode'
  | 'onToggleGeminiDesktopDeepResearch'
  | 'onClickGeminiDesktopCardAction'
  | 'onOpenOfficialGeminiDesktop'
  | 'onOpenGeminiDesktopRiskModal'
  | 'onOpenGeminiDesktopHealthModal'
  | 'onRecheckGeminiDesktopHealth'
  | 'onRevokeGeminiDesktopConsent'
> {
  const { bridge, activeSessionId, unknownSend } = params
  const controlsPid = bridge.controlsProcessId ?? undefined
  return {
    geminiDesktopStatus: bridge.status,
    geminiDesktopCheckingHealth: bridge.checkingHealth,
    geminiDesktopStreaming: Boolean(bridge.activeBridgeStream),
    geminiDesktopCooldownSec: bridge.cooldownRemainingSec,
    geminiDesktopElapsedSec: bridge.elapsedSec,
    geminiDesktopUnknownSend: unknownSend,
    geminiDesktopControls: bridge.controls,
    geminiDesktopLoadingControls: bridge.loadingControls,
    geminiDesktopInteractiveCards: bridge.interactiveCards,
    onRefreshGeminiDesktopControls: () => void bridge.refreshControls(controlsPid),
    onSelectGeminiDesktopModel: (next) =>
      void bridge.selectModel({
        ...(controlsPid ? { expectedProcessInstanceId: controlsPid } : {}),
        ...next
      }),
    onSetGeminiDesktopMode: (mode) =>
      void bridge.setMode({
        ...(controlsPid ? { expectedProcessInstanceId: controlsPid } : {}),
        mode
      }),
    onToggleGeminiDesktopDeepResearch: () =>
      void bridge.toggleDeepResearch({
        ...(controlsPid ? { expectedProcessInstanceId: controlsPid } : {}),
        desiredEnabled: !(
          bridge.controls?.deepResearchEnabled ??
          bridge.status?.lastHealth?.deepResearchEnabled ??
          false
        )
      }),
    onClickGeminiDesktopCardAction: async (action) => {
      await bridge.clickCardAction({
        sessionId: activeSessionId,
        ...action,
        processInstanceId: bridge.interactiveCardProcessId
      })
    },
    onOpenOfficialGeminiDesktop: () => void bridge.openOfficialApp(),
    onOpenGeminiDesktopRiskModal: params.onOpenRiskModal,
    onOpenGeminiDesktopHealthModal: params.onOpenHealthModal,
    onRecheckGeminiDesktopHealth: () => void bridge.runHealthCheck({ clearCircuit: true }),
    onRevokeGeminiDesktopConsent: params.onRevokeConsent
  }
}
