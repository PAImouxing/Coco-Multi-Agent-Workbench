import { toast } from 'sonner'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import {
  DEFAULT_MODEL_SENTINEL,
  useCocoCodexShellStore,
  type CocoThinkingLevel
} from './coco-codex-shell-store'
import {
  pickSupportedEffort,
  type CocoAgentComposerCapabilities
} from './coco-composer-capabilities'

export async function syncEmbeddedModelOption(input: {
  embeddedBridge: NativeChatEmbeddedBridge
  agentId: string
  modelId: string
  defaultModelId: string | null
  discoveredModels: readonly { id: string; label: string }[]
  isCurrentSeq: () => boolean
}): Promise<boolean> {
  const { embeddedBridge, agentId, modelId, defaultModelId, discoveredModels, isCurrentSeq } = input
  const isDefaultPick = modelId === DEFAULT_MODEL_SENTINEL
  const wireModel = isDefaultPick ? defaultModelId : modelId
  if (!wireModel) {
    toast.info('当前对话已锁定具体模型，切回 CLI 默认将在新建对话生效')
    if (isCurrentSeq()) {
      useCocoCodexShellStore.getState().setAgentModel(agentId, modelId)
    }
    return false
  }
  if (!(await embeddedBridge.setOption('model', wireModel))) {
    const label = discoveredModels.find((item) => item.id === modelId)?.label ?? modelId
    toast.error(
      isDefaultPick
        ? '无法切回该代理的默认模型，当前会话仍保持原模型'
        : `无法切换到模型“${label}”，当前会话仍保持原模型`
    )
    return false
  }
  return true
}

export async function syncEmbeddedThinkingOption(input: {
  embeddedBridge: NativeChatEmbeddedBridge
  capabilities: CocoAgentComposerCapabilities
  effortDisabledReason?: string
  level: CocoThinkingLevel
}): Promise<boolean> {
  const { embeddedBridge, capabilities, effortDisabledReason, level } = input
  if (capabilities.effortSettable === false) {
    toast.info(effortDisabledReason || '当前会话暂不可调整思考深度')
    return false
  }
  const effort = pickSupportedEffort(
    level,
    capabilities.supportedEfforts,
    capabilities.defaultEffort
  )
  if (!effort || !(await embeddedBridge.setOption('effort', effort))) {
    if (effort) {
      toast.error('未能切换思考深度，当前会话仍保持原档位')
    }
    return false
  }
  return true
}

export async function syncEmbeddedFastModeOption(input: {
  embeddedBridge: NativeChatEmbeddedBridge
  capabilities: CocoAgentComposerCapabilities
  fastModeDisabledReason?: string
  next: boolean
}): Promise<boolean> {
  const { embeddedBridge, capabilities, fastModeDisabledReason, next } = input
  if (capabilities.fastModeSettable === false) {
    toast.info(fastModeDisabledReason || '当前会话暂不可切换极速模式')
    return false
  }
  const fm = capabilities.fastMode
  if (!fm.supported) {
    return false
  }
  const ok =
    fm.optionId === 'fastMode'
      ? await embeddedBridge.setOption('fastMode', next)
      : await embeddedBridge.setOption('serviceTier', next ? fm.fastValue : fm.standardValue)
  if (!ok) {
    toast.error('未能切换极速模式，当前会话仍保持原状态')
    return false
  }
  return true
}

export function runApiTokenModelRefresh(params: {
  apiToken: { enabled: boolean } | null
  refreshing: boolean
  setRefreshing: (next: boolean) => void
  refresh: () => Promise<unknown>
}): void {
  if (!params.apiToken || params.refreshing) {
    return
  }
  if (!params.apiToken.enabled) {
    toast.info('该 API 令牌已禁用，请先在设置中启用后再刷新模型目录')
    return
  }
  params.setRefreshing(true)
  void params.refresh().finally(() => params.setRefreshing(false))
}

export function applySelectedModelToStore(params: {
  agentId: string
  modelId: string
  targetSessionId: string | null
  isLatestPick: boolean
}): void {
  const latestState = useCocoCodexShellStore.getState()
  if (params.targetSessionId) {
    latestState.setSessionModel(params.targetSessionId, params.modelId, {
      syncAgentDefault: params.isLatestPick
    })
  } else if (params.isLatestPick) {
    latestState.setAgentModel(params.agentId, params.modelId)
  }
}

export async function runComposerThinkingSelection(params: {
  embeddedBridge: NativeChatEmbeddedBridge | null
  capabilities: CocoAgentComposerCapabilities
  effortDisabledReason?: string
  level: CocoThinkingLevel
  isStillCurrent: () => boolean
}): Promise<void> {
  if (
    params.embeddedBridge &&
    params.capabilities.supportsEffort &&
    !(await syncEmbeddedThinkingOption({
      embeddedBridge: params.embeddedBridge,
      capabilities: params.capabilities,
      effortDisabledReason: params.effortDisabledReason,
      level: params.level
    }))
  ) {
    return
  }
  if (params.isStillCurrent()) {
    useCocoCodexShellStore.getState().setThinkingLevel(params.level)
  }
}

export async function runComposerFastModeToggle(params: {
  embeddedBridge: NativeChatEmbeddedBridge | null
  capabilities: CocoAgentComposerCapabilities
  fastModeDisabledReason?: string
  agentId: string
  next: boolean
  isStillCurrent: () => boolean
}): Promise<void> {
  if (!params.capabilities.fastMode.supported) {
    return
  }
  if (
    params.embeddedBridge &&
    !(await syncEmbeddedFastModeOption({
      embeddedBridge: params.embeddedBridge,
      capabilities: params.capabilities,
      fastModeDisabledReason: params.fastModeDisabledReason,
      next: params.next
    }))
  ) {
    return
  }
  if (params.isStillCurrent()) {
    useCocoCodexShellStore.getState().setAgentFastMode(params.agentId, params.next)
  }
}
