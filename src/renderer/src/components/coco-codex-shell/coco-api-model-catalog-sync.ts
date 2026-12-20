import { toast } from 'sonner'
import {
  resolveApiModelReasoningEfforts as resolveSharedApiModelReasoningEfforts,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary
} from '../../../../shared/api-tokens/custom-api-tokens'
import type { CocoThinkingLevel } from './coco-thinking-effort'
import { useCocoApiTokensStore } from './coco-api-tokens-client'

export const API_MODEL_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** Returns supported composer reasoning levels for an API provider/model pair, or [] when unsupported. */
export function resolveApiModelReasoningEfforts(
  provider: CustomApiTokenProvider | null | undefined,
  modelId: string | null | undefined
): readonly CocoThinkingLevel[] {
  return resolveSharedApiModelReasoningEfforts(provider, modelId)
}

const prewarmedApiTokenIds = new Set<string>()

/** Silently fetches models once per session for enabled API tokens that do not have cached models yet. */
export async function prewarmCustomApiTokenModels(
  tokens: readonly CustomApiTokenSummary[]
): Promise<void> {
  const api = typeof window !== 'undefined' ? window.api?.customApiTokens : undefined
  if (!api?.probeModels || !api?.syncModels) {
    return
  }
  const { probeModels, syncModels } = api
  const pending = tokens.filter(
    (token) => token.enabled && token.models.length === 0 && !prewarmedApiTokenIds.has(token.id)
  )
  if (pending.length === 0) {
    return
  }
  for (const token of pending) {
    prewarmedApiTokenIds.add(token.id)
  }
  const queue = [...pending]
  const worker = async (): Promise<void> => {
    for (let token = queue.shift(); token !== undefined; token = queue.shift()) {
      try {
        const res = await probeModels({
          tokenId: token.id,
          provider: token.provider,
          baseUrl: token.baseUrl
        })
        if (!res.ok || res.models.length === 0) {
          continue
        }
        const synced = await syncModels({
          id: token.id,
          expectedProvider: token.provider,
          expectedBaseUrl: token.baseUrl,
          expectedUpdatedAt: token.updatedAt,
          discoveredModels: res.models
        })
        useCocoApiTokensStore.getState().setTokens(synced.summaries)
      } catch {
        // Silent background prewarm must never disrupt UI with error toasts.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, queue.length) }, () => worker()))
}

const silentApiRefreshInFlight = new Set<string>()

/** Silently refreshes an API token's model catalog in background without clearing cached entries or showing toasts. */
export async function refreshCustomApiTokenModelsSilently(
  apiToken: CustomApiTokenSummary
): Promise<void> {
  if (!apiToken.enabled || silentApiRefreshInFlight.has(apiToken.id)) {
    return
  }
  const api = typeof window !== 'undefined' ? window.api?.customApiTokens : undefined
  if (!api?.probeModels || !api?.syncModels) {
    return
  }
  silentApiRefreshInFlight.add(apiToken.id)
  try {
    const res = await api.probeModels({
      tokenId: apiToken.id,
      provider: apiToken.provider,
      baseUrl: apiToken.baseUrl
    })
    if (!res.ok || res.models.length === 0) {
      return
    }
    const synced = await api.syncModels({
      id: apiToken.id,
      expectedProvider: apiToken.provider,
      expectedBaseUrl: apiToken.baseUrl,
      expectedUpdatedAt: apiToken.updatedAt,
      discoveredModels: res.models
    })
    useCocoApiTokensStore.getState().setTokens(synced.summaries)
  } catch {
    // Keep cached models untouched on silent refresh failure.
  } finally {
    silentApiRefreshInFlight.delete(apiToken.id)
  }
}

export async function refreshCustomApiTokenModels(apiToken: CustomApiTokenSummary): Promise<void> {
  if (!apiToken.enabled) {
    toast.info('该 API 令牌已禁用，请先在设置中启用后再刷新模型目录')
    return
  }
  const api = window.api?.customApiTokens
  if (!api) {
    toast.error('当前环境未挂载主进程 API 探测通道')
    return
  }
  try {
    const res = await api.probeModels({
      tokenId: apiToken.id,
      provider: apiToken.provider,
      baseUrl: apiToken.baseUrl
    })
    if (!res.ok) {
      toast.error(res.error || '刷新 API 模型目录失败')
      return
    }
    if (!api.syncModels) {
      toast.error('当前版本未挂载原子模型刷新接口')
      return
    }
    const synced = await api.syncModels({
      id: apiToken.id,
      expectedProvider: apiToken.provider,
      expectedBaseUrl: apiToken.baseUrl,
      expectedUpdatedAt: apiToken.updatedAt,
      discoveredModels: res.models
    })
    useCocoApiTokensStore.getState().setTokens(synced.summaries)
    toast[synced.updated ? 'success' : 'info'](
      synced.updated
        ? `已刷新模型目录，共 ${synced.summary?.models.length ?? 0} 个可用模型`
        : '该令牌已在其他位置变更或禁用，已跳过本次模型刷新'
    )
  } catch {
    toast.error('刷新 API 模型目录失败，已保留当前列表')
  }
}
