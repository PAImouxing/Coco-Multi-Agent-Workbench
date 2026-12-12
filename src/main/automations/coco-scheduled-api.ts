import { hasAutomationSchedule } from '../../shared/automation-event-triggers'
import type { Store } from '../persistence/loading-store/store'
import {
  CUSTOM_API_TOKEN_DEFAULT_BASE_URL,
  type ResolvedCustomApiToken
} from '../../shared/api-tokens/custom-api-tokens'
import {
  getRequiredApiKeyEnvNames,
  OFFICIAL_TOKEN_PROVIDER_BY_AGENT,
  normalizeCocoAutomationMaxFailures,
  normalizeCocoAutomationMaxTurns,
  evaluateCocoAutomationLaunchGuard,
  type CocoAutomationGuardConfig
} from '../../shared/automations/coco-automation-guard'
import type { Automation } from '../../shared/automations/automation-definition'
import type { AutomationRun } from '../../shared/automations/history/automation-run'
import type { CustomApiTokenStore } from '../api-tokens/custom-api-token-store'

export function scheduledGuard(guard?: CocoAutomationGuardConfig) {
  return {
    requireApiKey: true,
    maxTurns: normalizeCocoAutomationMaxTurns(guard?.maxTurns),
    maxConsecutiveFailures: normalizeCocoAutomationMaxFailures(guard?.maxConsecutiveFailures),
    resetAt: guard?.resetAt ?? 0
  }
}
export function resolveScheduledKey(
  agentId: string,
  env: NodeJS.ProcessEnv,
  store: Pick<CustomApiTokenStore, 'listSummaries' | 'resolveById'> | null
) {
  const provider = OFFICIAL_TOKEN_PROVIDER_BY_AGENT[agentId]
  const baseUrl = CUSTOM_API_TOKEN_DEFAULT_BASE_URL[provider]
  if (!baseUrl || !getRequiredApiKeyEnvNames(agentId).length) {
    throw new Error('定时任务不支持此代理的官方 API')
  }
  const valid = (token: ResolvedCustomApiToken) =>
    token.enabled &&
    token.provider === provider &&
    token.baseUrl.replace(/\/$/, '') === baseUrl &&
    token.apiKey.trim()
  if (store) {
    for (const row of store.listSummaries()) {
      if (!row.enabled || row.provider !== provider) {
        continue
      }
      const token = store.resolveById(row.id)
      if (token && valid(token)) {
        return { ...token, baseUrl }
      }
    }
  }
  const apiKey = getRequiredApiKeyEnvNames(agentId)
    .map((name) => env[name]?.trim())
    .find(Boolean)
  if (!apiKey) {
    throw new Error('请先配置对应厂商的官方 API Key，定时任务不能使用订阅或代理端点')
  }
  return {
    id: 'env',
    provider,
    apiKey,
    baseUrl,
    defaultModel: '',
    models: [],
    name: agentId,
    enabled: true,
    updatedAt: 0
  }
}

// 无桌面宿主的运行时只读取本进程对应厂商的 API Key，绝不接触订阅登录态。
let readStore: (() => CustomApiTokenStore) | undefined
export function bindScheduledKeyStore(read: () => CustomApiTokenStore) {
  readStore = read
}
export function requireScheduledKey(agentId: string) {
  return resolveScheduledKey(agentId, process.env, readStore?.() ?? null)
}

export async function admitScheduledRun(
  task: Pick<Automation, 'agentId' | 'cocoGuard'>,
  runs: readonly Pick<AutomationRun, 'id' | 'status' | 'createdAt'>[],
  id?: string
) {
  const token = requireScheduledKey(task.agentId)
  const check = evaluateCocoAutomationLaunchGuard({
    agentId: task.agentId,
    guard: scheduledGuard(task.cocoGuard),
    recentRuns: runs,
    currentRunId: id,
    configuredOfficialProviders: [token.provider]
  })
  if (!check.allowed) {
    throw new Error(check.message)
  }
  return token
}

export async function stopFailedSchedule(store: Store, run: AutomationRun, publish: () => void) {
  if (run.status === 'dispatch_failed') {
    const task = store.listAutomations().find((item) => item.id === run.automationId)
    if (task?.enabled && !task.bot) {
      const { countRecentConsecutiveFailures, normalizeCocoAutomationMaxFailures } =
        await import('../../shared/automations/coco-automation-guard')
      const failures = countRecentConsecutiveFailures(
        store
          .listAutomationRuns(task.id)
          .filter((entry) => entry.createdAt > (task.cocoGuard?.resetAt ?? 0))
      )
      if (failures >= normalizeCocoAutomationMaxFailures(task.cocoGuard?.maxConsecutiveFailures)) {
        store.updateAutomation(task.id, { enabled: false })
        await store.flushPendingOrThrowAsync()
        publish()
      }
    }
  }
}
export async function checkManualRun(store: Store, listed: Automation) {
  // Bot 的手动和后台入口统一在生产 botDispatcher 里检查，避免干扰纯事件分派。
  if (!listed.bot) {
    await admitScheduledRun(listed, store.listAutomationRuns(listed.id))
  }
}
// Bot 事件沿用事件处理流程。定时执行不能退回到交互式 Bot 会话。
export function checkBotSchedule(task: Pick<Automation, 'dtstart'>) {
  if (hasAutomationSchedule(task)) {
    throw new Error('Bot 会话不支持官方 API 定时执行，请选择项目定时任务')
  }
}
export function checkScheduleCreate(
  input: { agentId: string; enabled?: boolean; dtstart: number },
  bot: boolean
) {
  checkScheduleWrite(input.agentId, bot, input.enabled !== false, input.dtstart)
}
export function checkScheduleWrite(
  agentId: string,
  bot: boolean,
  enabled: boolean,
  dtstart: number
) {
  if (!enabled) {
    return
  }
  if (bot) {
    checkBotSchedule({ dtstart })
  } else {
    requireScheduledKey(agentId)
  }
}
export function checkScheduleUpdate(
  current: Pick<Automation, 'enabled' | 'bot' | 'agentId' | 'dtstart'>,
  patch: { agentId?: string; enabled?: boolean; dtstart?: number }
) {
  if (patch.enabled === true || patch.agentId !== undefined || patch.dtstart !== undefined) {
    checkScheduleWrite(
      patch.agentId ?? current.agentId,
      Boolean(current.bot),
      patch.enabled ?? current.enabled,
      patch.dtstart ?? current.dtstart
    )
  }
}
export function checkScheduleBatch(
  entries: readonly { id: string; updates: { enabled?: boolean } }[],
  get: (id: string) => Pick<Automation, 'bot' | 'agentId' | 'dtstart'>
) {
  for (const item of entries) {
    if (item.updates.enabled === true) {
      const task = get(item.id)
      checkScheduleWrite(task.agentId, Boolean(task.bot), true, task.dtstart)
    }
  }
}
