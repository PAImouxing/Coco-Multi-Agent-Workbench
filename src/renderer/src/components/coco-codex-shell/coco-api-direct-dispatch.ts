import { toast } from 'sonner'
import {
  normalizeApiReasoningEffort,
  normalizeCustomApiTokenModels,
  type ApiDirectChatMessage,
  type CustomApiTokenSummary
} from '../../../../shared/api-tokens/custom-api-tokens'
import { pickSupportedEffort } from './coco-thinking-effort'
import {
  buildTokenEndpointFingerprint,
  parseApiTokenIdFromAgentId,
  useCocoApiTokensStore
} from './coco-api-tokens-client'
import {
  API_MODEL_CATALOG_MAX_AGE_MS,
  prewarmCustomApiTokenModels,
  refreshCustomApiTokenModels,
  refreshCustomApiTokenModelsSilently,
  resolveApiModelReasoningEfforts
} from './coco-api-model-catalog-sync'
import {
  DEFAULT_MODEL_SENTINEL,
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoChatMessage,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { resolveEffectiveSessionModelId } from './coco-send-model-guard'
import { sendApiDirectPrompt } from './use-coco-api-direct-chat'

export {
  API_MODEL_CATALOG_MAX_AGE_MS,
  prewarmCustomApiTokenModels,
  refreshCustomApiTokenModels,
  refreshCustomApiTokenModelsSilently,
  resolveApiModelReasoningEfforts
}

export function buildApiDirectChatHistory(
  historyMessages: readonly Pick<CocoChatMessage, 'role' | 'content'>[],
  currentPrompt: string
): ApiDirectChatMessage[] {
  const out: ApiDirectChatMessage[] = []
  for (const msg of historyMessages) {
    const text = msg.content.trim()
    if (!text) {
      continue
    }
    out.push({ role: msg.role, content: msg.content })
  }
  const cleanPrompt = currentPrompt.trim()
  const last = out.at(-1)
  if (cleanPrompt && (!last || last.role !== 'user' || last.content.trim() !== cleanPrompt)) {
    out.push({ role: 'user', content: cleanPrompt })
  }
  return out
}

export function dispatchApiDirectSessionPrompt(
  agent: CocoAgentEntry,
  prompt: string,
  session: CocoRecentSession | null,
  onClearDrawer: () => void
): void {
  const shellState = useCocoCodexShellStore.getState()
  if (
    !session ||
    shellState.activeSessionId !== session.id ||
    shellState.activeAgentId !== agent.id ||
    session.agentId !== agent.id
  ) {
    return
  }
  const tokenId = agent.apiTokenId ?? parseApiTokenIdFromAgentId(agent.id)
  const token = tokenId
    ? useCocoApiTokensStore.getState().tokens.find((item) => item.id === tokenId)
    : null
  if (!tokenId || !token || !token.enabled) {
    toast.error(`${agent.name} 对应的 API 令牌已禁用或不存在，请重新配置`)
    return
  }
  const currentFingerprint = buildTokenEndpointFingerprint(token)
  const historyMessages = shellState.messagesBySession[session.id] ?? []
  if (session.apiEndpointFingerprint && session.apiEndpointFingerprint !== currentFingerprint) {
    toast.error(
      '该令牌的接口协议或服务地址已变更，为防止旧对话历史发送到新服务，请新建对话后再提问'
    )
    return
  }
  if (!session.apiEndpointFingerprint) {
    if (historyMessages.length > 0) {
      toast.error('该历史对话缺少接口归属记录，为防止旧对话历史发送到未知服务，请新建对话后再提问')
      return
    }
    shellState.bindSessionApiFingerprint(session.id, currentFingerprint)
  }
  const resolvedModel = resolveEffectiveSessionModelId({
    agentId: agent.id,
    activeSession: session,
    selectedModelByAgent: shellState.selectedModelByAgent
  })
  const allowedModels = normalizeCustomApiTokenModels(token.models, token.defaultModel).models
  const effectiveModelId =
    resolvedModel && resolvedModel !== DEFAULT_MODEL_SENTINEL
      ? resolvedModel
      : token.defaultModel.trim() || token.models[0]?.trim() || ''
  if (!effectiveModelId || !allowedModels.includes(effectiveModelId)) {
    toast.error('当前 API 令牌暂无匹配可用模型，请刷新检测或在设置中补充模型 ID 后再发送')
    return
  }
  if (session.modelId !== effectiveModelId) {
    shellState.setSessionModel(session.id, effectiveModelId, { syncAgentDefault: false })
  }
  onClearDrawer()
  const supportedEfforts = resolveApiModelReasoningEfforts(token.provider, effectiveModelId)
  const effectiveEffort =
    supportedEfforts.length > 0
      ? pickSupportedEffort(shellState.thinkingLevel, supportedEfforts, 'medium')
      : null
  const reasoningEffort = effectiveEffort ? normalizeApiReasoningEffort(effectiveEffort) : undefined
  void sendApiDirectPrompt({
    sessionId: session.id,
    agentId: agent.id,
    tokenId,
    modelId: effectiveModelId,
    expectedEndpointFingerprint: currentFingerprint,
    prompt,
    ...(reasoningEffort ? { reasoningEffort } : {}),
    historyMessages
  })
}

export function formatCocoComposerModelLabel(input: {
  agentKind: CocoAgentEntry['kind']
  currentModelId: string
  discoveredModels: readonly { id: string; label: string }[]
}): string {
  if (input.agentKind === 'web') {
    return '内置浏览器'
  }
  if (input.currentModelId === DEFAULT_MODEL_SENTINEL) {
    return input.agentKind === 'api' ? '选择模型' : '默认模型'
  }
  return (
    input.discoveredModels.find((item) => item.id === input.currentModelId)?.label ??
    input.currentModelId
  )
}

export function validateApiDirectModelSelection(input: {
  agentName: string
  cleanModel: string
  isExplicit: boolean
  apiToken?: CustomApiTokenSummary | null
  sessionEndpointFingerprint?: string
  sessionHasHistory?: boolean
}): { ok: true } | { ok: false; reason: string } {
  const {
    agentName,
    cleanModel,
    isExplicit,
    apiToken,
    sessionEndpointFingerprint,
    sessionHasHistory = false
  } = input
  if (!apiToken || !apiToken.enabled) {
    return {
      ok: false,
      reason: `${agentName} 对应的 API 令牌已禁用或不存在，请重新启用或配置后再发送`
    }
  }
  if (sessionHasHistory && !sessionEndpointFingerprint) {
    return {
      ok: false,
      reason: '该历史对话缺少接口归属记录，为防止旧对话历史发送到未知服务，请新建对话后再提问'
    }
  }
  if (
    sessionEndpointFingerprint &&
    sessionEndpointFingerprint !== buildTokenEndpointFingerprint(apiToken)
  ) {
    return {
      ok: false,
      reason: '该令牌的接口协议或服务地址已变更，为防止旧对话历史发送到新服务，请新建对话后再提问'
    }
  }
  const allowedModels = normalizeCustomApiTokenModels(apiToken.models, apiToken.defaultModel).models
  if (allowedModels.length === 0) {
    return {
      ok: false,
      reason: isExplicit
        ? `当前 API 令牌可用模型目录为空，无法确认所选模型“${cleanModel}”可用，请刷新检测或在设置中补充模型 ID 后再发送`
        : '请先刷新检测或在设置中补充可用模型 ID 后再发送'
    }
  }
  if (isExplicit && !allowedModels.includes(cleanModel)) {
    return {
      ok: false,
      reason: `所选模型“${cleanModel}”不在当前 API 令牌可用模型列表中，请刷新检测或更换模型后再发送`
    }
  }
  return { ok: true }
}

export function resolveApiAgentModelState(
  currentAgent: CocoAgentEntry,
  apiTokens: readonly CustomApiTokenSummary[],
  rawModelId: string
): {
  apiToken: CustomApiTokenSummary | null
  models: { id: string; label: string }[]
  currentModelId: string
  defaultModelId: string | null
} {
  const tokenId = currentAgent.apiTokenId ?? parseApiTokenIdFromAgentId(currentAgent.id)
  const apiToken = tokenId ? (apiTokens.find((item) => item.id === tokenId) ?? null) : null
  const modelIds = apiToken?.models ?? currentAgent.apiModels ?? []
  const defaultModelId = apiToken?.defaultModel || apiToken?.models[0] || null
  const currentModelId =
    rawModelId === DEFAULT_MODEL_SENTINEL
      ? defaultModelId || currentAgent.defaultModel || DEFAULT_MODEL_SENTINEL
      : rawModelId
  return {
    apiToken,
    models: modelIds.map((id) => ({ id, label: id })),
    currentModelId,
    defaultModelId
  }
}
