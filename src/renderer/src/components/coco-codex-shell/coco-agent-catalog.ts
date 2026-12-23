import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { isTuiAgentEnabled } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import {
  DEFAULT_MODEL_SENTINEL,
  GEMINI_DESKTOP_AGENT_ID,
  buildBuiltinCocoAgentEntry,
  isBuiltinAgentSupportedOnPlatform,
  isGeminiDesktopAgentId,
  resolveCocoPlatform,
  type CocoBuiltinAgentId
} from './coco-agent-builtin-catalog'
import { buildApiCocoAgentEntry, parseApiTokenIdFromAgentId } from './coco-api-tokens-client'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export {
  BUILTIN_COCO_AGENTS,
  DEFAULT_MODEL_SENTINEL,
  GEMINI_DESKTOP_AGENT_ID,
  GEMINI_DESKTOP_BUILTIN_AGENT,
  GEMINI_WEB_AGENT_ID,
  LEGACY_DEFAULT_BUILTIN_AGENT_IDS,
  LEGACY_GEMINI_DESKTOP_AGENT_ID,
  buildBuiltinCocoAgentEntry,
  describeBuiltinCocoAgentProtocol,
  isBuiltinAgentSupportedOnPlatform,
  isGeminiDesktopAgentId,
  listSupportedBuiltinCatalogAgents,
  listSupportedBuiltinTuiAgents,
  resolveCocoPlatform,
  type CocoBuiltinAgentId
} from './coco-agent-builtin-catalog'

export function normalizeBuiltinAgentId(raw: unknown): CocoBuiltinAgentId | null {
  if (typeof raw !== 'string') {
    return null
  }
  const clean = raw.trim()
  if (!clean) {
    return null
  }
  if (isGeminiDesktopAgentId(clean)) {
    return GEMINI_DESKTOP_AGENT_ID
  }
  return isTuiAgent(clean) ? clean : null
}

export function sanitizeAddedBuiltinAgentIds(raw: unknown): CocoBuiltinAgentId[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const seen = new Set<CocoBuiltinAgentId>()
  const out: CocoBuiltinAgentId[] = []
  for (const item of raw) {
    const normalized = normalizeBuiltinAgentId(item)
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized)
      out.push(normalized)
    }
  }
  return out
}

export function sanitizeAddedApiTokenIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') {
      continue
    }
    const clean = item.trim()
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
  }
  return out
}

/** 唯一侧栏/壳层可见代理真源：严格仅展示已添加内置代理、API 代理与自定义代理，绝不强塞未安装项。 */
export function getVisibleCocoAgents(params: {
  addedBuiltinAgentIds: readonly string[]
  addedApiTokenIds?: readonly string[]
  apiTokens?: readonly CustomApiTokenSummary[]
  customAgents: readonly CocoAgentEntry[]
  disabledTuiAgents?: readonly string[] | null
  platform?: NodeJS.Platform
}): CocoAgentEntry[] {
  const {
    addedBuiltinAgentIds,
    addedApiTokenIds,
    apiTokens,
    customAgents,
    disabledTuiAgents,
    platform
  } = params
  const resolvedPlatform = platform ?? resolveCocoPlatform()
  const result: CocoAgentEntry[] = []
  const seen = new Set<string>()

  for (const rawId of addedBuiltinAgentIds) {
    const id = normalizeBuiltinAgentId(rawId)
    if (
      !id ||
      seen.has(id) ||
      !isBuiltinAgentSupportedOnPlatform(id, resolvedPlatform) ||
      (id !== GEMINI_DESKTOP_AGENT_ID && !isTuiAgentEnabled(id, disabledTuiAgents))
    ) {
      continue
    }
    seen.add(id)
    result.push(buildBuiltinCocoAgentEntry(id, resolvedPlatform))
  }

  if (addedApiTokenIds && addedApiTokenIds.length > 0 && apiTokens && apiTokens.length > 0) {
    const enabledById = new Map<string, CustomApiTokenSummary>()
    for (const token of apiTokens) {
      if (token.enabled) {
        enabledById.set(token.id, token)
      }
    }
    for (const rawTokenId of addedApiTokenIds) {
      const tokenId = typeof rawTokenId === 'string' ? rawTokenId.trim() : ''
      const token = tokenId ? enabledById.get(tokenId) : undefined
      if (!token) {
        continue
      }
      const entry = buildApiCocoAgentEntry(token)
      if (!seen.has(entry.id)) {
        seen.add(entry.id)
        result.push(entry)
      }
    }
  }

  for (const agent of customAgents) {
    if (!seen.has(agent.id)) {
      seen.add(agent.id)
      result.push(agent)
    }
  }

  return result
}

/** 为历史会话与只读展示安全解析代理信息（即使该代理已从侧栏移除或侧栏为空也不会崩溃）。 */
export function resolveCocoAgentById(
  agentId: string,
  visibleAgentMap: ReadonlyMap<string, CocoAgentEntry>,
  customAgents?: readonly CocoAgentEntry[],
  platform?: NodeJS.Platform,
  apiTokens?: readonly CustomApiTokenSummary[]
): CocoAgentEntry {
  const cleanId = agentId.trim()
  if (cleanId) {
    const fromVisible = visibleAgentMap.get(cleanId)
    if (fromVisible) {
      return fromVisible
    }
    const apiTokenId = parseApiTokenIdFromAgentId(cleanId)
    if (apiTokenId) {
      const matched = apiTokens?.find((token) => token.id === apiTokenId)
      if (matched) {
        return buildApiCocoAgentEntry(matched)
      }
      return {
        id: cleanId,
        name: 'API 代理（已移除）',
        kind: 'api',
        iconKind: 'custom',
        badgeText: 'API',
        apiTokenId,
        builtIn: false,
        defaultModel: DEFAULT_MODEL_SENTINEL
      }
    }
    const fromCustom = customAgents?.find((item) => item.id === cleanId)
    if (fromCustom) {
      return fromCustom
    }
    const builtinId = normalizeBuiltinAgentId(cleanId)
    if (builtinId) {
      return buildBuiltinCocoAgentEntry(builtinId, platform)
    }
  }
  return {
    id: cleanId || 'unassigned',
    name: cleanId || '未添加代理',
    kind: 'cli',
    iconKind: 'custom',
    builtIn: false,
    defaultModel: DEFAULT_MODEL_SENTINEL
  }
}

/** 删除代理后的智能回退：优先切到相邻可见项，删空时置空 `''`，绝不硬编码回退 `'claude'`。 */
export function resolveNextActiveAgentAfterRemoval(params: {
  removedId: string
  currentActiveAgentId: string
  orderedVisibleIds: readonly string[]
}): string {
  const { removedId, currentActiveAgentId, orderedVisibleIds } = params
  const remaining = orderedVisibleIds.filter((id) => id !== removedId)
  if (currentActiveAgentId !== removedId) {
    return currentActiveAgentId && remaining.includes(currentActiveAgentId)
      ? currentActiveAgentId
      : (remaining[0] ?? '')
  }
  if (remaining.length === 0) {
    return ''
  }
  const removedIndex = orderedVisibleIds.indexOf(removedId)
  return removedIndex === -1
    ? remaining[0]
    : remaining[Math.min(removedIndex, remaining.length - 1)]
}
