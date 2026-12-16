import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import {
  TUI_AGENT_CONFIG,
  getTuiAgentLaunchCommand,
  isTuiAgent
} from '../../../../shared/agent-launch/catalog/tui-agent-config'
import {
  ALL_TUI_AGENTS,
  tuiAgentDisplayName
} from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import {
  TUI_AGENT_AUTO_PICK_ORDER,
  isTuiAgentEnabled
} from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import { buildApiCocoAgentEntry, parseApiTokenIdFromAgentId } from './coco-api-tokens-client'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export const DEFAULT_MODEL_SENTINEL = '__cli_default__'

const makeBuiltinEntry = (
  id: 'claude' | 'codex' | 'antigravity' | 'gemini',
  name: string,
  commandOrUrl: string
): CocoAgentEntry => ({
  id,
  name,
  kind: 'cli',
  iconKind: id,
  commandOrUrl,
  builtIn: true,
  defaultModel: DEFAULT_MODEL_SENTINEL
})

export const BUILTIN_COCO_AGENTS: CocoAgentEntry[] = [
  makeBuiltinEntry('claude', 'Claude Code', 'claude'),
  makeBuiltinEntry('codex', 'Codex', 'codex'),
  makeBuiltinEntry('antigravity', 'Antigravity', 'agy -p'),
  makeBuiltinEntry('gemini', 'Gemini', 'gemini')
]

export const LEGACY_DEFAULT_BUILTIN_AGENT_IDS: readonly TuiAgent[] = [
  'claude',
  'codex',
  'antigravity',
  'gemini'
] as const

const CORE_BUILTIN_MAP = new Map<string, CocoAgentEntry>(
  BUILTIN_COCO_AGENTS.map((agent) => [agent.id, agent])
)

export function resolveCocoPlatform(userAgent?: string): NodeJS.Platform {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (/mac/i.test(ua)) {
    return 'darwin'
  }
  if (/linux/i.test(ua)) {
    return 'linux'
  }
  return 'win32'
}

export function isBuiltinAgentSupportedOnPlatform(
  id: TuiAgent,
  platform: NodeJS.Platform = resolveCocoPlatform()
): boolean {
  const unsupported = TUI_AGENT_CONFIG[id].detectUnsupportedRuntimes
  return !unsupported || !unsupported.includes(platform)
}

/** 枚举当前平台可探测的全部内置代理（Windows 精确 44 个），核心 4 项置前，其余按稳定顺序排列。 */
export function listSupportedBuiltinTuiAgents(
  platform: NodeJS.Platform = resolveCocoPlatform()
): TuiAgent[] {
  const ordered: TuiAgent[] = []
  const seen = new Set<TuiAgent>()
  const appendIfSupported = (id: TuiAgent): void => {
    if (seen.has(id) || !isBuiltinAgentSupportedOnPlatform(id, platform)) {
      return
    }
    seen.add(id)
    ordered.push(id)
  }

  for (const id of LEGACY_DEFAULT_BUILTIN_AGENT_IDS) {
    appendIfSupported(id)
  }
  for (const id of TUI_AGENT_AUTO_PICK_ORDER) {
    appendIfSupported(id)
  }
  for (const id of ALL_TUI_AGENTS) {
    appendIfSupported(id)
  }
  return ordered
}

export function describeBuiltinCocoAgentProtocol(
  id: TuiAgent,
  isStructuredCapable: boolean
): string {
  if (id === 'codex') {
    return '原生 App Server'
  }
  if (id === 'claude') {
    return '原生 Control'
  }
  return isStructuredCapable ? '原生 ACP' : '终端 PTY'
}

export function buildBuiltinCocoAgentEntry(
  id: TuiAgent,
  platform: NodeJS.Platform = resolveCocoPlatform()
): CocoAgentEntry {
  const core = CORE_BUILTIN_MAP.get(id)
  if (core) {
    return core
  }
  const cfg = TUI_AGENT_CONFIG[id]
  const displayName = tuiAgentDisplayName(id) ?? id
  return {
    id,
    name: displayName,
    kind: 'cli',
    iconKind: 'custom',
    commandOrUrl: getTuiAgentLaunchCommand(cfg, platform),
    description: `${displayName} CLI`,
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  }
}

export function normalizeBuiltinAgentId(raw: unknown): TuiAgent | null {
  if (typeof raw !== 'string') {
    return null
  }
  const clean = raw.trim()
  if (!clean) {
    return null
  }
  const migrated = clean === 'gemini-web' ? 'gemini' : clean
  return isTuiAgent(migrated) ? migrated : null
}

export function sanitizeAddedBuiltinAgentIds(raw: unknown): TuiAgent[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const seen = new Set<TuiAgent>()
  const out: TuiAgent[] = []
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
      !isTuiAgentEnabled(id, disabledTuiAgents)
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
