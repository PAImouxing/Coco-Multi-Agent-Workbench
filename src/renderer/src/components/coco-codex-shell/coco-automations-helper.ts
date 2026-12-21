import {
  buildGuardedExtraAgentArgs,
  DEFAULT_COCO_AUTOMATION_MAX_FAILURES,
  DEFAULT_COCO_AUTOMATION_MAX_TURNS,
  isForbiddenAutomationAgent,
  normalizeCocoAutomationMaxFailures,
  normalizeCocoAutomationMaxTurns
} from '../../../../shared/automations/coco-automation-guard'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type {
  Automation,
  AutomationCreateInput,
  AutomationSchedulePreset,
  AutomationWorkspaceMode
} from '../../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import { buildAutomationRrule } from '../../../../shared/automations/scheduling/automation-schedule-occurrences'
import type { Repo } from '../../../../shared/repository/repo-types'
import {
  deleteAutomationForTarget,
  listAutomationsForTarget,
  runAutomationNowForTarget,
  toRuntimeAutomationCreateInput,
  updateAutomationForTarget,
  type AutomationHostTarget
} from '@/components/automations/hosts/automation-host-client'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

export type CocoAutomationPreset = Exclude<AutomationSchedulePreset, 'custom'>

export type CocoAutomationTemplate = {
  id: string
  title: string
  desc: string
  scheduleLabel: string
  preset: CocoAutomationPreset
  time: string
  dayOfWeek?: number
  defaultAgentId: TuiAgent
  prompt: string
}

export type CocoAutomationAgentOption = {
  id: TuiAgent
  label: string
  apiKeyHint: string
}

export const COCO_AUTOMATION_AGENT_OPTIONS: readonly CocoAutomationAgentOption[] = [
  { id: 'codex', label: 'Codex', apiKeyHint: 'OPENAI_API_KEY' },
  { id: 'claude', label: 'Claude Code', apiKeyHint: 'ANTHROPIC_API_KEY' },
  { id: 'antigravity', label: 'Antigravity', apiKeyHint: '官方 API Key' },
  { id: 'opencode', label: 'OpenCode', apiKeyHint: '官方 API Key' }
]

export const COCO_AUTOMATION_TEMPLATES: readonly CocoAutomationTemplate[] = [
  {
    id: 'tpl-repo-health',
    title: '工作日仓库健康巡检',
    desc: '扫描过期依赖、潜在漏洞与失败单测，在独立 Worktree 内只读输出中文摘要。',
    scheduleLabel: '工作日 09:00',
    preset: 'weekdays',
    time: '09:00',
    defaultAgentId: 'codex',
    prompt: '请检查当前仓库过期的依赖包、高危安全公告与核心单测状态，仅做只读扫描并输出中文摘要。'
  },
  {
    id: 'tpl-daily-review',
    title: '每日变更与分支汇总',
    desc: '汇总近 24 小时提交、未合并 Worktree 状态与风险点，输出简明中文日报。',
    scheduleLabel: '每天 18:30',
    preset: 'daily',
    time: '18:30',
    defaultAgentId: 'claude',
    prompt: '请汇总过去 24 小时的 git log、未合并 Worktree 与风险点，输出简短中文日报。'
  },
  {
    id: 'tpl-design-gate',
    title: '每周设计系统门禁巡查',
    desc: '定期核查新增组件是否存在裸色或越界样式，提前暴露规范回归。',
    scheduleLabel: '每周一 10:00',
    preset: 'weekly',
    time: '10:00',
    dayOfWeek: 1,
    defaultAgentId: 'codex',
    prompt: '请运行项目设计系统门禁与类型检查，列出所有违规文件与最小修复建议。'
  },
  {
    id: 'tpl-hourly-queue',
    title: '每小时异常队列巡检',
    desc: '检查卡住的后台任务、过期构建产物与失败校验，仅汇报需人工处理的问题。',
    scheduleLabel: '每小时整点',
    preset: 'hourly',
    time: '00:00',
    defaultAgentId: 'codex',
    prompt: '检查当前工作区是否存在失败校验、遗留临时锁或卡住队列，仅汇报需要人工处理的问题。'
  }
]

export type CocoAutomationDraftInput = {
  name: string
  prompt: string
  repoId: string
  workspaceMode: AutomationWorkspaceMode
  workspaceId?: string | null
  agentId: TuiAgent
  preset: CocoAutomationPreset
  time: string
  dayOfWeek?: number
  timezone?: string
  enableImmediately: boolean
  tosApiKeyConfirmed: boolean
  maxTurns?: number
  maxConsecutiveFailures?: number
  now?: number
}

export function parseTimeText(time: string): { hour: number; minute: number } {
  const [rawH, rawM] = time.split(':').map((part) => Number(part))
  return {
    hour: Number.isInteger(rawH) && rawH >= 0 && rawH <= 23 ? rawH : 9,
    minute: Number.isInteger(rawM) && rawM >= 0 && rawM <= 59 ? rawM : 0
  }
}

export function buildCocoAutomationRrule(args: {
  preset: CocoAutomationPreset
  time: string
  dayOfWeek?: number
}): string {
  const { hour, minute } = parseTimeText(args.time)
  return buildAutomationRrule({
    preset: args.preset,
    hour,
    minute,
    dayOfWeek: args.dayOfWeek ?? 1
  })
}

export function formatCocoAutomationScheduleSummary(rrule: string): string {
  const upper = rrule.trim().toUpperCase()
  if (!upper) {
    return '事件触发'
  }
  const hourMatch = upper.match(/BYHOUR=(\d+)/)
  const minMatch = upper.match(/BYMINUTE=(\d+)/)
  const hh = hourMatch ? hourMatch[1].padStart(2, '0') : '00'
  const mm = minMatch ? minMatch[1].padStart(2, '0') : '00'
  if (upper.includes('FREQ=HOURLY')) {
    return `每小时 :${mm}`
  }
  if (upper.includes('BYDAY=MO,TU,WE,TH,FR')) {
    return `工作日 ${hh}:${mm}`
  }
  if (upper.includes('FREQ=WEEKLY')) {
    const dayMatch = upper.match(/BYDAY=([A-Z,]+)/)
    const dayMap: Record<string, string> = {
      MO: '周一',
      TU: '周二',
      WE: '周三',
      TH: '周四',
      FR: '周五',
      SA: '周六',
      SU: '周日'
    }
    const dayLabel = dayMatch
      ? dayMatch[1]
          .split(',')
          .map((code) => dayMap[code] ?? code)
          .join('、')
      : '每周'
    return `${dayLabel} ${hh}:${mm}`
  }
  if (upper.includes('FREQ=DAILY')) {
    return `每天 ${hh}:${mm}`
  }
  return rrule
}

export function resolveCocoAutomationRepoName(
  automation: Pick<Automation, 'projectId' | 'runContext'>,
  repos: readonly Pick<Repo, 'id' | 'displayName'>[]
): string {
  const repoId = automation.runContext?.repoId || automation.projectId
  if (!repoId) {
    return '未绑定仓库'
  }
  const matched = repos.find((repo) => repo.id === repoId)
  return matched?.displayName ?? repoId
}

export function resolveCocoAutomationAgentLabel(agentId: string): string {
  const found = COCO_AUTOMATION_AGENT_OPTIONS.find((item) => item.id === agentId)
  return found ? found.label : agentId
}

/**
 * 构造符合宿主 `automation.create` 契约的输入，并执行 2026 防封 ToS 硬闸门：
 * 未勾选「仅使用官方 API Key（严禁消费订阅 OAuth）」时禁止直接启用定时任务。
 */
export function buildCocoAutomationCreateInput(
  draft: CocoAutomationDraftInput
): AutomationCreateInput {
  const name = draft.name.trim()
  const prompt = draft.prompt.trim()
  const repoId = draft.repoId.trim()
  if (isForbiddenAutomationAgent(draft.agentId)) {
    throw new Error(
      '防封合规拦截：定时任务永久禁止选择「Gemini 桌面端桥接」（定时任务仅支持已配置官方 API Key 的通道）。'
    )
  }
  if (!name) {
    throw new Error('请填写定时任务名称。')
  }
  if (!prompt) {
    throw new Error('请填写定时任务执行提示词。')
  }
  if (!repoId) {
    throw new Error('请先导入并选择一个本地项目仓库。')
  }
  if (draft.enableImmediately && !draft.tosApiKeyConfirmed) {
    throw new Error(
      '防封合规拦截：启用后台定时任务前，必须确认仅使用官方 API Key（非消费订阅 OAuth）。'
    )
  }
  if (draft.workspaceMode === 'existing' && !draft.workspaceId?.trim()) {
    throw new Error('复用工作区模式需要绑定该仓库下的具体 Worktree。')
  }

  const rrule = buildCocoAutomationRrule({
    preset: draft.preset,
    time: draft.time,
    dayOfWeek: draft.dayOfWeek
  })
  const timezone =
    draft.timezone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  const safeMaxTurns = normalizeCocoAutomationMaxTurns(
    draft.maxTurns ?? DEFAULT_COCO_AUTOMATION_MAX_TURNS
  )
  const safeMaxFailures = normalizeCocoAutomationMaxFailures(
    draft.maxConsecutiveFailures ?? DEFAULT_COCO_AUTOMATION_MAX_FAILURES
  )
  const guardedArgs = buildGuardedExtraAgentArgs({
    agentId: draft.agentId,
    maxTurns: safeMaxTurns
  })

  return {
    name,
    prompt,
    agentId: draft.agentId,
    ...(guardedArgs ? { extraAgentArgs: guardedArgs } : {}),
    projectId: repoId,
    workspaceMode: draft.workspaceMode,
    workspaceId: draft.workspaceMode === 'existing' ? draft.workspaceId?.trim() || null : null,
    timezone,
    timezoneExplicit: true,
    rrule,
    dtstart: draft.now ?? Date.now(),
    enabled: draft.enableImmediately && draft.tosApiKeyConfirmed,
    missedRunGraceMinutes: 720,
    cocoGuard: {
      requireApiKey: true,
      maxTurns: safeMaxTurns,
      maxConsecutiveFailures: safeMaxFailures
    }
  }
}

export type CocoAutomationRpcDeps = {
  listAutomations: (target: AutomationHostTarget) => Promise<Automation[]>
  createAutomation: (
    target: AutomationHostTarget,
    input: AutomationCreateInput
  ) => Promise<Automation>
  updateAutomation: (
    automation: Pick<Automation, 'id' | 'runContext'>,
    updates: { enabled: boolean },
    sourceTarget: AutomationHostTarget
  ) => Promise<Automation>
  runAutomationNow: (
    automation: Pick<Automation, 'id' | 'runContext'>,
    sourceTarget: AutomationHostTarget
  ) => Promise<AutomationRun>
  deleteAutomation: (
    automation: Pick<Automation, 'id' | 'runContext'>,
    sourceTarget: AutomationHostTarget
  ) => Promise<void>
}

export const defaultCocoAutomationRpcDeps: CocoAutomationRpcDeps = {
  listAutomations: (target) => listAutomationsForTarget(target),
  createAutomation: async (target, input) => {
    const result = await callRuntimeRpc<{ automation: Automation }>(
      target,
      'automation.create',
      toRuntimeAutomationCreateInput(input),
      { timeoutMs: 15_000 }
    )
    return result.automation
  },
  updateAutomation: (automation, updates, sourceTarget) =>
    updateAutomationForTarget(automation, updates, sourceTarget),
  runAutomationNow: (automation, sourceTarget) =>
    runAutomationNowForTarget(automation, sourceTarget),
  deleteAutomation: (automation, sourceTarget) =>
    deleteAutomationForTarget(automation, sourceTarget)
}

export async function createCocoAutomationFromDraft(
  target: AutomationHostTarget,
  draft: CocoAutomationDraftInput,
  deps: Pick<CocoAutomationRpcDeps, 'createAutomation'> = defaultCocoAutomationRpcDeps
): Promise<Automation> {
  const input = buildCocoAutomationCreateInput(draft)
  return await deps.createAutomation(target, input)
}
