import type { TuiAgent } from '../agent-launch/catalog/tui-agent'
import type { CustomApiTokenProvider } from '../api-tokens/custom-api-tokens'
import type { AutomationRun } from './history/automation-run'

export const DEFAULT_COCO_AUTOMATION_MAX_TURNS = 8
export const MIN_COCO_AUTOMATION_MAX_TURNS = 1
export const MAX_COCO_AUTOMATION_MAX_TURNS = 30
export const DEFAULT_COCO_AUTOMATION_MAX_FAILURES = 3

export type CocoAutomationGuardConfig = {
  /** 主进程调度前强校验对应厂商官方 API Key，禁消费订阅无人值守 */
  requireApiKey: boolean
  /** 单次运行最大轮数上限（默认 8） */
  resetAt?: number
  maxTurns: number
  /** 连续失败达到阈值时主进程硬熔断（默认 3） */
  maxConsecutiveFailures: number
}

export type CocoAutomationGuardEvaluation =
  | { allowed: true }
  | {
      allowed: false
      reason: 'missing_api_key' | 'consecutive_failures' | 'forbidden_channel'
      message: string
    }

const FORBIDDEN_AUTOMATION_AGENT_PATTERN =
  /(?:desktop[-_]?bridge|gemini[-_:]?desktop|gemini[-_:]?web)/i

/** 2026 防封 ToS 红线：Gemini 桌面端桥接严禁接入任何定时任务、批处理或无人值守调度。 */
export function isForbiddenAutomationAgent(agentId: string | null | undefined): boolean {
  const value = String(agentId ?? '').trim()
  if (!value) {
    return false
  }
  return FORBIDDEN_AUTOMATION_AGENT_PATTERN.test(value)
}

const REQUIRED_API_KEY_ENV_BY_AGENT: Readonly<Record<string, readonly string[]>> = {
  claude: ['ANTHROPIC_API_KEY'],
  codex: ['OPENAI_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  antigravity: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  agy: ['GEMINI_API_KEY', 'GOOGLE_API_KEY']
}

export const OFFICIAL_TOKEN_PROVIDER_BY_AGENT: Readonly<Record<string, CustomApiTokenProvider>> = {
  claude: 'anthropic',
  codex: 'openai',
  gemini: 'google',
  antigravity: 'google',
  agy: 'google'
}

export function normalizeCocoAutomationMaxTurns(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_COCO_AUTOMATION_MAX_TURNS
  }
  return Math.min(
    MAX_COCO_AUTOMATION_MAX_TURNS,
    Math.max(MIN_COCO_AUTOMATION_MAX_TURNS, Math.floor(value))
  )
}

export function normalizeCocoAutomationMaxFailures(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_COCO_AUTOMATION_MAX_FAILURES
  }
  return Math.min(10, Math.max(1, Math.floor(value)))
}

export function getRequiredApiKeyEnvNames(agentId: TuiAgent | string): readonly string[] {
  const key = String(agentId || '').toLowerCase()
  return REQUIRED_API_KEY_ENV_BY_AGENT[key] ?? []
}

export function buildGuardedExtraAgentArgs(params: {
  agentId: TuiAgent | string
  existingArgs?: string
  maxTurns: number
}): string | undefined {
  const safeTurns = normalizeCocoAutomationMaxTurns(params.maxTurns)
  const trimmed = params.existingArgs?.trim() || ''
  const agentKey = String(params.agentId || '').toLowerCase()

  if (agentKey === 'claude') {
    if (/--max-turns(?:\s|=)/i.test(trimmed)) {
      return trimmed || undefined
    }
    return trimmed ? `${trimmed} --max-turns ${safeTurns}` : `--max-turns ${safeTurns}`
  }

  return trimmed || undefined
}

export function countRecentConsecutiveFailures(
  runs: readonly Pick<AutomationRun, 'id' | 'status' | 'createdAt'>[],
  excludeRunId?: string
): number {
  const ordered = [...runs]
    .filter((item) => item.id !== excludeRunId)
    .sort((a, b) => b.createdAt - a.createdAt)

  let consecutive = 0
  for (const run of ordered) {
    if (run.status === 'dispatch_failed') {
      consecutive += 1
      continue
    }
    if (run.status === 'completed' || run.status === 'dispatched' || run.status === 'dispatching') {
      break
    }
  }
  return consecutive
}

export function evaluateCocoAutomationLaunchGuard(params: {
  agentId: TuiAgent | string
  geminiChannel?: string | null
  guard?: CocoAutomationGuardConfig | null
  recentRuns?: readonly Pick<AutomationRun, 'id' | 'status' | 'createdAt'>[]
  currentRunId?: string
  env?: Readonly<Record<string, string | undefined>>
  configuredOfficialProviders?: readonly CustomApiTokenProvider[]
}): CocoAutomationGuardEvaluation {
  const {
    agentId,
    geminiChannel,
    guard,
    recentRuns = [],
    currentRunId,
    env = {},
    configuredOfficialProviders = []
  } = params
  if (
    isForbiddenAutomationAgent(agentId) ||
    (String(agentId || '')
      .trim()
      .toLowerCase() === 'gemini' &&
      String(geminiChannel ?? '')
        .trim()
        .toLowerCase() === 'desktop-bridge')
  ) {
    return {
      allowed: false,
      reason: 'forbidden_channel',
      message:
        '防封合规硬拦截：定时任务与无人值守调度永久禁止使用「Gemini 桌面端桥接」（定时任务仅支持已配置官方 API Key 的通道）。'
    }
  }
  if (!guard) {
    return { allowed: true }
  }

  if (guard.requireApiKey) {
    const requiredEnvNames = getRequiredApiKeyEnvNames(agentId)
    if (!requiredEnvNames.length) {
      return {
        allowed: false,
        reason: 'missing_api_key',
        message: '该代理没有受支持的官方 API 通道'
      }
    }
    if (requiredEnvNames.length > 0) {
      const hasEnvKey = requiredEnvNames.some((envName) => Boolean(env[envName]?.trim()))
      const mappedProvider = OFFICIAL_TOKEN_PROVIDER_BY_AGENT[String(agentId || '').toLowerCase()]
      const hasStoredOfficialToken =
        Boolean(mappedProvider) && configuredOfficialProviders.includes(mappedProvider)
      if (!hasEnvKey && !hasStoredOfficialToken) {
        return {
          allowed: false,
          reason: 'missing_api_key',
          message: `已熔断：后台定时任务必须配置官方 API Key（${requiredEnvNames.join(' 或 ')}，或在「设置 → 代理与 API Key」启用对应官方 API 令牌）以遵守防封 ToS 红线，禁止使用消费订阅态无人值守运行。`
        }
      }
    }
  }

  const maxFailures = normalizeCocoAutomationMaxFailures(guard.maxConsecutiveFailures)
  const consecutiveFailures = countRecentConsecutiveFailures(
    recentRuns.filter((run) => run.createdAt > (guard.resetAt ?? 0)),
    currentRunId
  )
  if (consecutiveFailures >= maxFailures) {
    return {
      allowed: false,
      reason: 'consecutive_failures',
      message: `已熔断：该定时任务已连续失败 ${consecutiveFailures} 次（阈值 ${maxFailures} 次），为防止死循环耗尽额度已阻断本次调度，请排查后重跑。`
    }
  }

  return { allowed: true }
}
