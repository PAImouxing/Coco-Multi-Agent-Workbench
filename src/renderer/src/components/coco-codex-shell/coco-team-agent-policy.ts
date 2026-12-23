import {
  toSupportedNativeBotAgent,
  type SupportedNativeBotAgent
} from '../../../../shared/orchestration/team-group-native-room-types'
import { isGeminiDesktopAgentId } from './coco-agent-builtin-catalog'
import type { CocoAgentEntry } from './coco-codex-shell-types'

export type LocalInventoryOutcomeLike = {
  ids: readonly string[] | null
  state: 'pending' | 'successful' | 'failed'
}

export type DefaultTeamRoles = {
  commanderAgent: SupportedNativeBotAgent
  advisorAgent: SupportedNativeBotAgent
  executorAgent: SupportedNativeBotAgent
}

/** 解析代理在原生 Bot 协作房间中受支持的真实引擎 ID；不受支持（网页端或未知自定义 CLI）返回 null。 */
export function resolveSupportedNativeBotAgent(
  agentOrId: CocoAgentEntry | string
): SupportedNativeBotAgent | null {
  if (typeof agentOrId === 'string') {
    const trimmed = agentOrId.trim()
    if (isGeminiDesktopAgentId(trimmed.toLowerCase())) {
      return null
    }
    return toSupportedNativeBotAgent(trimmed)
  }
  if (agentOrId.kind === 'web' || agentOrId.kind === 'api' || agentOrId.kind === 'desktop') {
    return null
  }
  const direct = toSupportedNativeBotAgent(agentOrId.id.trim())
  if (direct) {
    return direct
  }
  const firstToken = (agentOrId.commandOrUrl ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  if (firstToken === 'agy') {
    return toSupportedNativeBotAgent('antigravity')
  }
  return firstToken ? toSupportedNativeBotAgent(firstToken) : null
}

/** 合并原生 Bot 选项：基础选项与侧栏可见代理均严格过滤至原生 BOT_AGENTS 支持集。 */
export function mergeTeamBotAgentOptions(
  baseOptions: readonly { id: string; label: string }[],
  visibleAgents: readonly CocoAgentEntry[]
): { id: string; label: string }[] {
  const list: { id: string; label: string }[] = []
  const seen = new Set<string>()
  for (const opt of baseOptions) {
    const supportedId = toSupportedNativeBotAgent(opt.id)
    if (supportedId && !seen.has(supportedId)) {
      seen.add(supportedId)
      list.push({ id: supportedId, label: opt.label })
    }
  }
  for (const agent of visibleAgents) {
    const supportedId = resolveSupportedNativeBotAgent(agent)
    if (supportedId && !seen.has(supportedId)) {
      seen.add(supportedId)
      list.push({ id: supportedId, label: agent.name })
    }
  }
  return list
}

export function resolveDefaultTeamBotAgentId(
  visibleAgents: readonly CocoAgentEntry[],
  groupExecutorAgent: string | undefined,
  options: readonly { id: string; label: string }[]
): string {
  for (const agent of visibleAgents) {
    const supported = resolveSupportedNativeBotAgent(agent)
    if (supported && options.some((opt) => opt.id === supported)) {
      return supported
    }
  }
  const fromGroup = groupExecutorAgent ? resolveSupportedNativeBotAgent(groupExecutorAgent) : null
  return fromGroup ?? options[0]?.id ?? 'codex'
}

/** 为新建多模型协同群智能选择初始角色；当本机检测已完成或失败时严格受实测 CLI 约束，零可用代理返回 null。 */
export function pickDefaultTeamRoles(params: {
  visibleAgents: readonly CocoAgentEntry[]
  detectedIds?: readonly string[] | null
  probeState?: 'pending' | 'successful' | 'failed'
}): DefaultTeamRoles | null {
  const detectedSupported = new Set<SupportedNativeBotAgent>()
  for (const id of params.detectedIds ?? []) {
    const supported = resolveSupportedNativeBotAgent(id)
    if (supported) {
      detectedSupported.add(supported)
    }
  }
  if (params.probeState === 'pending' && detectedSupported.size === 0) {
    return null
  }
  const constrainByProbe = params.probeState === 'successful' || params.probeState === 'failed'
  const pool: SupportedNativeBotAgent[] = []
  const pushUnique = (candidate: SupportedNativeBotAgent | null): void => {
    if (candidate && !pool.includes(candidate)) {
      pool.push(candidate)
    }
  }
  for (const agent of params.visibleAgents) {
    const supported = resolveSupportedNativeBotAgent(agent)
    if (supported && (!constrainByProbe || detectedSupported.has(supported))) {
      pushUnique(supported)
    }
  }
  for (const supported of detectedSupported) {
    pushUnique(supported)
  }
  if (pool.length === 0) {
    return null
  }
  const pickPreferred = (
    preferred: readonly SupportedNativeBotAgent[],
    used: ReadonlySet<SupportedNativeBotAgent>
  ): SupportedNativeBotAgent => {
    for (const candidate of preferred) {
      if (pool.includes(candidate) && !used.has(candidate)) {
        return candidate
      }
    }
    return pool.find((candidate) => !used.has(candidate)) ?? pool[0]
  }
  const used = new Set<SupportedNativeBotAgent>()
  const commanderAgent = pickPreferred(['claude', 'codex', 'antigravity', 'kimi'], used)
  used.add(commanderAgent)
  const advisorAgent = pickPreferred(['antigravity', 'kimi', 'claude', 'codex'], used)
  used.add(advisorAgent)
  const executorAgent = pickPreferred(['codex', 'claude', 'antigravity', 'kimi'], used)
  return { commanderAgent, advisorAgent, executorAgent }
}

/** 综合当前上下文与原生上下文检测状态，按「有可用代理 -> 有在途 -> 有失败 -> 全成功零代理」顺序规划建群。 */
export function resolveTeamCreationPlan(params: {
  visibleAgents: readonly CocoAgentEntry[]
  activeOutcome?: LocalInventoryOutcomeLike | null
  nativeOutcome?: LocalInventoryOutcomeLike | null
  fallbackDetectedIds?: readonly string[] | null
}):
  | { ok: true; roles: DefaultTeamRoles }
  | { ok: false; shouldOpenDetectModal: boolean; notice: string } {
  const outcomes = [params.activeOutcome, params.nativeOutcome].filter(
    (item): item is LocalInventoryOutcomeLike => Boolean(item)
  )
  if (outcomes.length === 0) {
    const roles = pickDefaultTeamRoles({
      visibleAgents: params.visibleAgents,
      detectedIds: params.fallbackDetectedIds
    })
    return roles
      ? { ok: true, roles }
      : {
          ok: false,
          shouldOpenDetectModal: true,
          notice: '当前本机暂无可用的协作代理，请先检测并安装后再建群'
        }
  }

  const succeededIds = outcomes
    .filter((item) => item.state === 'successful')
    .flatMap((item) => item.ids ?? [])
  const roles = pickDefaultTeamRoles({
    visibleAgents: params.visibleAgents,
    detectedIds: succeededIds,
    probeState: 'successful'
  })
  if (roles) {
    return { ok: true, roles }
  }
  if (outcomes.some((item) => item.state === 'pending')) {
    return { ok: false, shouldOpenDetectModal: false, notice: '正在检测本机可用代理，请稍后再试' }
  }
  if (outcomes.some((item) => item.state === 'failed')) {
    return {
      ok: false,
      shouldOpenDetectModal: true,
      notice: '本机代理检测失败，请重新检测后再建群'
    }
  }
  return {
    ok: false,
    shouldOpenDetectModal: true,
    notice: '当前本机暂无可用的协作代理，请先检测并安装后再建群'
  }
}

/** 供侧栏建群按钮直接读取当前上下文与原生探测状态并给出建群规划。 */
export function planSidebarTeamCreation(params: {
  visibleAgents: readonly CocoAgentEntry[]
  activeWorktreeId?: string | null
  readLocalAgentInventory?: (
    worktreeId?: string | null,
    includeDisabled?: boolean,
    nativeHost?: boolean
  ) => LocalInventoryOutcomeLike
  detectedAgentIds?: readonly string[] | null
}):
  | { ok: true; roles: DefaultTeamRoles }
  | { ok: false; shouldOpenDetectModal: boolean; notice: string } {
  return resolveTeamCreationPlan({
    visibleAgents: params.visibleAgents,
    activeOutcome: params.readLocalAgentInventory?.(params.activeWorktreeId),
    nativeOutcome: params.readLocalAgentInventory?.(undefined, false, true),
    fallbackDetectedIds: params.detectedAgentIds
  })
}
