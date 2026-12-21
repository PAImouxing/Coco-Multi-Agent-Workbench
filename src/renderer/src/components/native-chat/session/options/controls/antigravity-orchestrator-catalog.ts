import type {
  AntigravityOrchestratorDraft,
  AntigravityOrchestratorSettings
} from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import { buildSparseOrchestratorPatch } from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import type { AgentSessionModelOption } from '../../../../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import {
  ORCHESTRATOR_EXECUTOR_PRESETS,
  ORCHESTRATOR_PLANNER_PRESETS,
  formatOrchestratorEffortLabel,
  formatOrchestratorInnerName,
  parseAntigravityOrchestratorChoice
} from './antigravity-orchestrator-menu'

export const FOLLOW_CLIENT_DEFAULT_VALUE = ''

export type OrchestratorEffortChoice = { value: string; label: string }

export type OrchestratorModelOption = {
  value: string
  label: string
  roleBadge: string
  efforts: readonly OrchestratorEffortChoice[]
  isOrchestrator?: boolean
  isUnknown?: boolean
  isSavedCustom?: boolean
}

export type OrchestratorCatalogModelView = {
  source: 'dynamic' | 'fallback'
  plannerOptions: readonly OrchestratorModelOption[]
  executorOptions: readonly OrchestratorModelOption[]
}

export type OrchestratorEffortFieldState = {
  options: readonly OrchestratorEffortChoice[]
  incompatible: boolean
  warningMessage: string | null
  hasCatalogEfforts: boolean
}

const KNOWN_FAMILY_HINT = /\b(gemini|claude|gpt|o[134]|deepseek|qwen|llama|orchestrator)\b/i
const FALLBACK_STANDARD_EFFORTS: readonly OrchestratorEffortChoice[] = [
  { value: 'low', label: '低 (low)' },
  { value: 'medium', label: '中 (medium)' },
  { value: 'high', label: '高 (high)' }
]
const FALLBACK_EXTENDED_EFFORTS: readonly OrchestratorEffortChoice[] = [
  ...FALLBACK_STANDARD_EFFORTS,
  { value: 'xhigh', label: '超高 (xhigh)' }
]
const DEFAULT_EFFORT_CHOICE: OrchestratorEffortChoice = {
  value: FOLLOW_CLIENT_DEFAULT_VALUE,
  label: '跟随客户端默认'
}

const normalizeKey = (value: string): string => value.trim().toLowerCase()

function normalizeEffortChoice(effort: { value: string }): OrchestratorEffortChoice {
  const value = effort.value.trim()
  const zh = formatOrchestratorEffortLabel(value)
  return { value, label: zh === value ? value : `${zh} (${value})` }
}

const isKnownModel = (model: Pick<AgentSessionModelOption, 'id' | 'label'>): boolean =>
  KNOWN_FAMILY_HINT.test(model.id) || KNOWN_FAMILY_HINT.test(model.label)

function findMatchingRegularModel(
  rawInner: string,
  regularModels: readonly AgentSessionModelOption[]
): AgentSessionModelOption | undefined {
  const innerKey = normalizeKey(rawInner)
  const friendlyKey = normalizeKey(formatOrchestratorInnerName(rawInner))
  return regularModels.find((item) => {
    const idKey = normalizeKey(item.id)
    const labelKey = normalizeKey(item.label)
    return (
      idKey === innerKey ||
      labelKey === innerKey ||
      labelKey === friendlyKey ||
      idKey.endsWith(`-${innerKey}`) ||
      labelKey.includes(innerKey)
    )
  })
}

function withPreservedCurrentModel(
  options: readonly OrchestratorModelOption[],
  currentValue: string,
  allDynamicModels: readonly AgentSessionModelOption[]
): OrchestratorModelOption[] {
  const trimmed = currentValue.trim()
  if (!trimmed || options.some((item) => item.value === trimmed)) {
    return [...options]
  }
  const key = normalizeKey(trimmed)
  const matched = allDynamicModels.find((item) => {
    const idKey = normalizeKey(item.id)
    const labelKey = normalizeKey(item.label)
    const inner = parseAntigravityOrchestratorChoice(
      { value: item.id, label: item.label },
      item.label
    )?.displayName
    return (
      idKey === key ||
      labelKey === key ||
      (inner ? normalizeKey(inner) === key : false) ||
      labelKey.replace(/^gemini\s+/, 'gemini 4 ') === key ||
      key.replace(/^gemini\s+4\s+/, 'gemini ') === labelKey
    )
  })
  return [
    {
      value: trimmed,
      label: trimmed,
      roleBadge: '当前已配置',
      efforts: matched?.efforts.map(normalizeEffortChoice) ?? [],
      isSavedCustom: true
    },
    ...options
  ]
}

const buildFallbackOptions = (presets: readonly string[]): OrchestratorModelOption[] =>
  presets.map((name) => ({
    value: name,
    label: name,
    roleBadge: '内置预设',
    efforts: /neon|helium|hydrogen/i.test(name)
      ? FALLBACK_EXTENDED_EFFORTS
      : FALLBACK_STANDARD_EFFORTS
  }))

export function buildOrchestratorCatalogOptions(input: {
  catalogModels: readonly AgentSessionModelOption[]
  currentPlannerModel: string
  currentExecutorModel: string
}): OrchestratorCatalogModelView {
  const { catalogModels, currentPlannerModel, currentExecutorModel } = input
  if (catalogModels.length === 0) {
    return {
      source: 'fallback',
      plannerOptions: withPreservedCurrentModel(
        buildFallbackOptions(ORCHESTRATOR_PLANNER_PRESETS),
        currentPlannerModel,
        []
      ),
      executorOptions: withPreservedCurrentModel(
        buildFallbackOptions(ORCHESTRATOR_EXECUTOR_PRESETS),
        currentExecutorModel,
        []
      )
    }
  }
  const orchestratorModels: { model: AgentSessionModelOption; rawInner: string }[] = []
  const regularModels: AgentSessionModelOption[] = []
  for (const model of catalogModels) {
    const parsed = parseAntigravityOrchestratorChoice(
      { value: model.id, label: model.label },
      model.label
    )
    if (parsed) {
      orchestratorModels.push({ model, rawInner: parsed.rawInner })
    } else {
      regularModels.push(model)
    }
  }
  const plannerFromOrchestrator: OrchestratorModelOption[] = orchestratorModels.map(
    ({ model, rawInner }) => {
      const ownEfforts = model.efforts.map(normalizeEffortChoice)
      const linked =
        ownEfforts.length === 0 ? findMatchingRegularModel(rawInner, regularModels) : undefined
      return {
        value: model.id,
        label: model.label || model.id,
        roleBadge: '官方规划',
        efforts:
          ownEfforts.length > 0 ? ownEfforts : (linked?.efforts.map(normalizeEffortChoice) ?? []),
        isOrchestrator: true
      }
    }
  )
  const toRegular = (
    m: AgentSessionModelOption,
    knownRole: string,
    unknownRole: string
  ): OrchestratorModelOption => {
    const unknown = !isKnownModel(m)
    return {
      value: m.id,
      label: m.label || m.id,
      roleBadge: unknown ? unknownRole : knownRole,
      efforts: m.efforts.map(normalizeEffortChoice),
      ...(unknown ? { isUnknown: true } : {})
    }
  }
  const plannerBase = [
    ...plannerFromOrchestrator,
    ...regularModels.map((m) => toRegular(m, '常规模型', '未知新模型 · 通用'))
  ]
  const executorRegular = regularModels.map((m) => toRegular(m, '执行可用', '未知新模型 · 执行'))
  return {
    source: 'dynamic',
    plannerOptions: withPreservedCurrentModel(plannerBase, currentPlannerModel, catalogModels),
    executorOptions: withPreservedCurrentModel(
      executorRegular.length > 0 ? executorRegular : plannerFromOrchestrator,
      currentExecutorModel,
      catalogModels
    )
  }
}

export function resolveEffortFieldState(input: {
  modelValue: string
  effortValue: string
  options: readonly OrchestratorModelOption[]
  baselineEffort: string | undefined
  modelChanged: boolean
}): OrchestratorEffortFieldState {
  const { modelValue, effortValue, options, baselineEffort, modelChanged } = input
  const trimmedEffort = effortValue.trim()
  const modelKey = normalizeKey(modelValue)
  const matchedModel = modelKey
    ? options.find(
        (item) => normalizeKey(item.value) === modelKey || normalizeKey(item.label) === modelKey
      )
    : undefined
  const supported = matchedModel?.efforts ?? []
  const effortText = trimmedEffort ? formatOrchestratorEffortLabel(trimmedEffort) : ''

  if (supported.length === 0) {
    const preserved = trimmedEffort
      ? [{ value: trimmedEffort, label: `${effortText}（当前已配置）` }]
      : []
    return {
      options: [DEFAULT_EFFORT_CHOICE, ...preserved],
      incompatible: false,
      warningMessage: null,
      hasCatalogEfforts: false
    }
  }

  const normalizedEffort = normalizeKey(trimmedEffort)
  if (!trimmedEffort || supported.some((item) => normalizeKey(item.value) === normalizedEffort)) {
    return {
      options: [DEFAULT_EFFORT_CHOICE, ...supported],
      incompatible: false,
      warningMessage: null,
      hasCatalogEfforts: true
    }
  }

  const preservedBaseline =
    !modelChanged &&
    baselineEffort !== undefined &&
    normalizeKey(baselineEffort) === normalizedEffort
  return {
    options: [
      DEFAULT_EFFORT_CHOICE,
      {
        value: trimmedEffort,
        label: preservedBaseline
          ? `${effortText}（原值保留）`
          : `${effortText}（当前模型不支持，请重选）`
      },
      ...supported
    ],
    incompatible: !preservedBaseline,
    warningMessage: preservedBaseline
      ? `当前配置档位「${effortText}」不在该模型已知列表内，未修改将原样保留。`
      : `所选模型不支持思考档位「${effortText}」，请手动选择兼容档位或切换为「跟随客户端默认」（不会自动降档）。`,
    hasCatalogEfforts: true
  }
}

export function deriveOrchestratorModalView(input: {
  baseline: AntigravityOrchestratorSettings
  draft: AntigravityOrchestratorDraft
  catalogModels: readonly AgentSessionModelOption[]
  catalogLoading: boolean
}) {
  const { baseline, draft, catalogModels, catalogLoading } = input
  const catalogView = buildOrchestratorCatalogOptions({
    catalogModels,
    currentPlannerModel: draft.plannerModel,
    currentExecutorModel: draft.executorModel
  })
  const resolveRole = (role: 'planner' | 'executor') => {
    const modelValue = role === 'planner' ? draft.plannerModel : draft.executorModel
    const baselineModel = role === 'planner' ? baseline.plannerModel : baseline.executorModel
    return resolveEffortFieldState({
      modelValue,
      effortValue: role === 'planner' ? draft.plannerEffort : draft.executorEffort,
      options: role === 'planner' ? catalogView.plannerOptions : catalogView.executorOptions,
      baselineEffort: role === 'planner' ? baseline.plannerEffort : baseline.executorEffort,
      modelChanged: (modelValue.trim() || undefined) !== (baselineModel?.trim() || undefined)
    })
  }
  const plannerEffortState = resolveRole('planner')
  const executorEffortState = resolveRole('executor')
  const pendingPatch = buildSparseOrchestratorPatch(draft, baseline)
  const catalogStatusText =
    catalogView.source === 'dynamic'
      ? `已接入本机动态模型目录（${catalogModels.length} 项）${catalogLoading ? ' · 后台刷新中…' : ''}`
      : catalogLoading
        ? '正在读取本机 Antigravity 动态模型目录…'
        : '本机动态模型目录暂不可用，已降级为内置兼容预设'
  return {
    catalogView,
    plannerEffortState,
    executorEffortState,
    pendingPatch,
    pendingCount: Object.keys(pendingPatch).length,
    hasIncompatibleEffort: plannerEffortState.incompatible || executorEffortState.incompatible,
    catalogStatusText
  }
}
