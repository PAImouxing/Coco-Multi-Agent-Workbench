import type React from 'react'
import { Lock } from 'lucide-react'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import type { GeminiDesktopStatusSnapshot } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { CocoGeminiDesktopStatusBar, CocoGeminiSlowAndErrorBar } from './CocoGeminiChannelControls'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-store'
import type { CocoGeminiChannel } from './coco-gemini-channels'
import { GEMINI_DESKTOP_FIXED_MODEL_LABEL } from './use-coco-gemini-desktop-bridge'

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
    session: CocoRecentSession | null
  ) => void
}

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
    isGeminiDesktopBridge &&
    (barState === 'tripped_or_not_ready' ||
      barState === 'quota_exhausted' ||
      barState === 'unconsented')
  const cooldownSec = params.cooldownSec ?? 0
  const textareaDisabled =
    isGeminiDesktopBridge && (Boolean(params.streaming) || blockedOrExhausted)
  const sendDisabled = isGeminiDesktopBridge && (blockedOrExhausted || cooldownSec > 0)
  const sendTitle = !isGeminiDesktopBridge
    ? undefined
    : cooldownSec > 0
      ? `提交冷却中，还剩 ${cooldownSec} 秒`
      : blockedOrExhausted
        ? '当前桌面端桥接未就绪或已熔断，请先按提示处理'
        : '通过原生无障碍低频人工发送到桌面 2'
  const placeholder = isGeminiDesktopBridge
    ? params.streaming
      ? '桌面 2 后台生成回复中，当前会话全应用单飞锁定…'
      : blockedOrExhausted
        ? '桥接已熔断或未就绪，请先按上方 7 项体检指引排查后点击「重新检查」…'
        : cooldownSec > 0
          ? '冷却中仍可继续编写下一条纯文本草稿（≤ 8,000 字），冷却结束即可手动发送…'
          : '向 Gemini 桌面端发送消息（纯文本，Enter 发送，Shift + Enter 换行）'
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
  isGeminiAgent: boolean
  isGeminiDesktopBridge: boolean
  geminiChannel: CocoGeminiChannel
  geminiErrorText: string | null
  hasGeminiApiToken: boolean
  consentAccepted: boolean
  status?: GeminiDesktopStatusSnapshot | null
  checkingHealth?: boolean
  streaming?: boolean
  cooldownSec?: number
  elapsedSec?: number
  unknownSend?: boolean
  onSwitchToApi: () => void
  onSwitchToAntigravity: () => void
  onOpenRiskModal?: () => void
  onOpenHealthModal?: () => void
  onRecheckHealth?: () => void
  onRevokeConsent?: () => void
  onStopStream?: () => void
}): React.JSX.Element | null {
  if (props.isGeminiDesktopBridge) {
    return (
      <CocoGeminiDesktopStatusBar
        status={props.status ?? null}
        consentAccepted={props.consentAccepted}
        checkingHealth={Boolean(props.checkingHealth)}
        isStreaming={Boolean(props.streaming)}
        cooldownRemainingSec={props.cooldownSec ?? 0}
        elapsedSec={props.elapsedSec ?? 0}
        unknownSendResult={Boolean(props.unknownSend)}
        onOpenRiskModal={() => props.onOpenRiskModal?.()}
        onOpenHealthModal={() => props.onOpenHealthModal?.()}
        onRecheck={() => props.onRecheckHealth?.()}
        onRevokeConsent={() => props.onRevokeConsent?.()}
        onStopGeneration={() => props.onStopStream?.()}
        onSwitchToApi={props.onSwitchToApi}
      />
    )
  }
  if (props.isGeminiAgent) {
    return (
      <CocoGeminiSlowAndErrorBar
        channel={props.geminiChannel}
        errorText={props.geminiErrorText}
        hasGeminiApiToken={props.hasGeminiApiToken}
        onSwitchToApi={props.onSwitchToApi}
        onSwitchToAntigravity={props.onSwitchToAntigravity}
        onOpenDesktopRiskModal={() => props.onOpenRiskModal?.()}
      />
    )
  }
  return null
}

export function CocoGeminiDesktopFixedModelBadges(props?: {
  detectedModel?: string | null
  onOpenHealthModal?: () => void
}): React.JSX.Element {
  const onOpenHealthModal = props?.onOpenHealthModal
  const normalizedModel = props?.detectedModel?.trim() ?? ''
  const modelLabel = normalizedModel
    ? `桌面端 · ${normalizedModel}`
    : GEMINI_DESKTOP_FIXED_MODEL_LABEL
  return (
    <>
      <span
        className="coco-gemini-fixed-model-tag"
        data-testid="gemini-desktop-fixed-model"
        title="实际模型由官方桌面端决定，Coco 绝不自动切换模式"
      >
        <Lock size={11} aria-hidden="true" />
        <span>{modelLabel}</span>
      </span>
      <span className="coco-gemini-plain-hint">仅纯文本 · 不传附件 / 不跑工具</span>
      {onOpenHealthModal ? (
        <button
          type="button"
          className="coco-v2-pill-btn"
          data-testid="gemini-desktop-health-entry"
          onClick={onOpenHealthModal}
        >
          体检 / 授权
        </button>
      ) : null}
    </>
  )
}
