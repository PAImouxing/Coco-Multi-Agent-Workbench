import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import type {
  SessionOptionDescriptor,
  SessionOptionDisabledReason
} from '../../../../shared/native-chat/input/native-chat-session-options'
import type { AgentDiscoveredCatalogEntry } from '@/components/team-preset/useTeamAgentModelCatalog'
import { DEFAULT_MODEL_SENTINEL } from './coco-codex-shell-types'
import { validateApiDirectModelSelection } from './coco-api-direct-dispatch'

export type CocoPromptDispatchMode = 'web' | 'api-direct' | 'structured-chat' | 'terminal-pty'

export type SendModelValidationResult =
  | { ok: true; syncModelId?: string; verifyAfterSync?: boolean }
  | { ok: false; reason: string }

function readLiveModelBySource(
  liveOptionSnapshot: readonly SessionOptionDescriptor[] | null | undefined,
  allowDispatched: boolean
): string | null {
  const d = liveOptionSnapshot?.find((item) => item.id === 'model' && item.kind.type === 'select')
  if (!d || d.kind.type !== 'select') {
    return null
  }
  const ok =
    d.valueSource === 'reported' ||
    d.valueSource === 'applied' ||
    (allowDispatched && d.valueSource === 'dispatched' && d.transport === 'agent-session')
  return ok ? d.kind.currentValue?.trim() || null : null
}

export const readConfirmedLiveModelId = (
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null
): string | null => readLiveModelBySource(liveOptionSnapshot, false)

const readPostSyncLiveModelId = (
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null
): string | null => readLiveModelBySource(liveOptionSnapshot, true)

/** Single source of truth for composer display, send validation, launch options, and cross-review. */
export function resolveEffectiveSessionModelId(input: {
  agentId: string
  activeSession?: { agentId: string; modelId?: string } | null
  selectedModelByAgent: Readonly<Record<string, string>>
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null
}): string {
  const { agentId, activeSession, selectedModelByAgent, liveOptionSnapshot } = input
  if (activeSession && activeSession.agentId === agentId) {
    const bound = activeSession.modelId?.trim()
    if (bound) {
      return bound
    }
    const liveReported = readConfirmedLiveModelId(liveOptionSnapshot)
    if (liveReported) {
      return liveReported
    }
  }
  return selectedModelByAgent[agentId]?.trim() || DEFAULT_MODEL_SENTINEL
}

export function mergeDiscoveredModelOptions(
  catalogChoices: readonly { id: string; label: string }[],
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null
): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = []
  const seen = new Set<string>()
  const append = (id: string, label?: string): void => {
    const cleanId = id.trim()
    if (!cleanId || seen.has(cleanId)) {
      return
    }
    seen.add(cleanId)
    out.push({ id: cleanId, label: label?.trim() || cleanId })
  }
  for (const item of catalogChoices) {
    append(item.id, item.label)
  }
  const liveModelOption = liveOptionSnapshot?.find(
    (item) => item.id === 'model' && item.kind.type === 'select'
  )
  if (liveModelOption && liveModelOption.kind.type === 'select') {
    for (const choice of liveModelOption.kind.choices) {
      append(String(choice.value), choice.label)
    }
  }
  return out
}

export function readLiveEffortValue(
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null,
  selectedModelId?: string | null
): string | null {
  if (!liveOptionSnapshot || liveOptionSnapshot.length === 0) {
    return null
  }
  const cleanId = selectedModelId?.trim() ?? ''
  if (cleanId && cleanId !== DEFAULT_MODEL_SENTINEL) {
    const current = readPostSyncLiveModelId(liveOptionSnapshot)
    if (!current || current !== cleanId) {
      return null
    }
  }
  const descriptor = liveOptionSnapshot.find(
    (item) => item.id === 'effort' && item.kind.type === 'select'
  )
  if (
    !descriptor ||
    descriptor.kind.type !== 'select' ||
    descriptor.valueSource === 'unknown' ||
    !descriptor.kind.currentValue
  ) {
    return null
  }
  return descriptor.kind.currentValue.trim() || null
}

/** Only accepts an explicitly marked default model; never guesses using list order. */
export function resolveDefaultCatalogModelId(input: {
  catalog?: AgentDiscoveredCatalogEntry | null
}): string | null {
  const explicitDefault = input.catalog?.models.find((m) => m.isDefault === true)?.id?.trim()
  return explicitDefault || null
}

const DISABLED_REASON_TEXT: Readonly<Record<SessionOptionDisabledReason, string>> = {
  'available-after-session-start': '会话启动后可调整',
  'set-when-session-starts': '将在会话启动时生效',
  'models-loading': '正在检测模型目录，请稍候',
  'sign-in-for-models': '请先登录后调整此项'
}

export function formatSessionOptionDisabledReason(
  reason?: SessionOptionDisabledReason | null
): string | undefined {
  return reason ? DISABLED_REASON_TEXT[reason] : undefined
}

export function formatEmptyModelCatalogNote(
  isStructuredAgent: boolean,
  unavailable: AgentSessionUnavailable | null,
  isApiAgent?: boolean
): string {
  if (isApiAgent) {
    return '暂未检测到可用模型，请点击刷新检测或前往设置补充模型 ID。'
  }
  if (!isStructuredAgent) {
    return '当前自定义 CLI 代理仅支持跟随其默认模型配置。'
  }
  if (unavailable?.reason === 'notSignedIn') {
    return '当前代理尚未登录，请先完成登录后点击右上角刷新以检测模型。'
  }
  if (unavailable?.reason === 'cliMissing') {
    return '未检测到本机 CLI，请先安装后点击右上角刷新以检测模型。'
  }
  if (unavailable?.reason === 'agentCommandNotRunnable') {
    return '本机 CLI 命令不可执行，请检查环境或路径配置后重试。'
  }
  return '暂未检测到独立模型列表，可点击右上角刷新重检；发送时将使用该 CLI 默认配置。'
}

function formatUnavailableSendReason(
  agentName: string,
  unavailable: AgentSessionUnavailable
): string {
  if (unavailable.reason === 'notSignedIn') {
    return `${agentName} 尚未登录，请先完成登录后再发送`
  }
  if (unavailable.reason === 'cliMissing') {
    return `未检测到本机 ${agentName} CLI，请先安装后再发送`
  }
  return `${agentName} 启动命令不可执行，请检查环境配置后重试`
}

export function validateSelectedModelForSend(input: {
  agentName: string
  dispatchMode: CocoPromptDispatchMode
  selectedModelId: string
  catalog?: AgentDiscoveredCatalogEntry | null
  catalogLoading?: boolean
  catalogUnavailable?: AgentSessionUnavailable | null
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null
  apiToken?: CustomApiTokenSummary | null
  sessionEndpointFingerprint?: string
  sessionHasHistory?: boolean
  hasActiveBridge: boolean
  phase?: 'pre-send' | 'post-sync'
}): SendModelValidationResult {
  const {
    agentName,
    dispatchMode,
    selectedModelId,
    catalog,
    catalogLoading = false,
    catalogUnavailable,
    liveOptionSnapshot,
    apiToken,
    sessionEndpointFingerprint,
    sessionHasHistory = false,
    hasActiveBridge,
    phase = 'pre-send'
  } = input
  if (dispatchMode === 'web') {
    return { ok: false, reason: '网页代理仅支持在内置浏览器中人工访问' }
  }
  const cleanModel = selectedModelId.trim()
  const isExplicit = Boolean(cleanModel && cleanModel !== DEFAULT_MODEL_SENTINEL)

  if (dispatchMode === 'api-direct') {
    return validateApiDirectModelSelection({
      agentName,
      cleanModel,
      isExplicit,
      apiToken,
      sessionEndpointFingerprint,
      sessionHasHistory
    })
  }

  if (dispatchMode === 'terminal-pty') {
    return isExplicit
      ? {
          ok: false,
          reason: `${agentName} 为终端 CLI 模式，暂不支持指定模型，请切回“跟随 CLI 默认”后发送`
        }
      : { ok: true }
  }

  const catalogModels = catalog?.models ?? []
  const matchedCatalogModel = catalogModels.find(
    (m) => m.id === cleanModel || m.resolvedModel === cleanModel
  )
  const modelDescriptor = liveOptionSnapshot?.find(
    (item) => item.id === 'model' && item.kind.type === 'select'
  )
  const snapshotChoices =
    modelDescriptor && modelDescriptor.kind.type === 'select'
      ? modelDescriptor.kind.choices.map((choice) => String(choice.value).trim()).filter(Boolean)
      : []

  if (catalogUnavailable && (!hasActiveBridge || snapshotChoices.length === 0)) {
    return { ok: false, reason: formatUnavailableSendReason(agentName, catalogUnavailable) }
  }

  if (!isExplicit) {
    return { ok: true }
  }

  if (hasActiveBridge) {
    const hasLiveChoices = snapshotChoices.length > 0
    const hasKnownChoices = hasLiveChoices || catalogModels.length > 0
    if (!hasKnownChoices) {
      return {
        ok: false,
        reason: catalogLoading
          ? '正在检测模型目录，请稍候片刻后再发送'
          : catalog && catalogModels.length === 0
            ? `当前代理返回空模型目录，无法确认模型“${cleanModel}”可用，请刷新或切回默认模型`
            : `尚未获取到可用模型目录，无法确认模型“${cleanModel}”可用，请刷新模型目录后再发送`
      }
    }
    // Why: when live session choices exist, they are authoritative over potentially stale cached catalog entries.
    const modelInKnownChoices = hasLiveChoices
      ? snapshotChoices.includes(cleanModel) ||
        (matchedCatalogModel?.resolvedModel
          ? snapshotChoices.includes(matchedCatalogModel.resolvedModel)
          : false)
      : Boolean(matchedCatalogModel)
    if (!modelInKnownChoices) {
      return {
        ok: false,
        reason: `所选模型“${cleanModel}”当前不可用或无权限，请刷新模型目录或更换模型后再发送`
      }
    }

    const fallbackModel = modelDescriptor?.fallbackModel?.trim() ?? ''
    if (
      fallbackModel &&
      fallbackModel !== cleanModel &&
      fallbackModel !== matchedCatalogModel?.resolvedModel
    ) {
      return {
        ok: false,
        reason: `当前会话已降级运行“${fallbackModel}”，无法保证使用所选模型“${cleanModel}”，请更换模型或新建对话后再发送`
      }
    }

    const snapshotCurrent =
      phase === 'post-sync'
        ? readPostSyncLiveModelId(liveOptionSnapshot)
        : readConfirmedLiveModelId(liveOptionSnapshot)
    const matchesCurrent =
      Boolean(snapshotCurrent) &&
      (snapshotCurrent === cleanModel ||
        (Boolean(matchedCatalogModel?.resolvedModel) &&
          snapshotCurrent === matchedCatalogModel?.resolvedModel))
    if (!matchesCurrent) {
      return { ok: true, syncModelId: cleanModel, verifyAfterSync: true }
    }
    return { ok: true }
  }

  if (catalogLoading && !catalog) {
    return { ok: false, reason: '正在检测模型目录，请稍候片刻后再发送' }
  }
  if (!catalog) {
    return { ok: false, reason: `尚未获取 ${agentName} 模型目录，请稍候或点击模型菜单刷新后再发送` }
  }
  if (catalogModels.length === 0) {
    return {
      ok: false,
      reason: `${agentName} 当前返回空模型目录，请刷新重试或切回“跟随 CLI 默认”后再发送`
    }
  }
  if (!matchedCatalogModel) {
    return {
      ok: false,
      reason: `所选模型“${cleanModel}”不在 ${agentName} 可用目录中，请刷新模型目录或重选模型后再发送`
    }
  }
  return { ok: true }
}
