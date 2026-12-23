import type { PipelineModelOption } from './pipeline-types'
import {
  CROSS_MODEL_REVIEW_LIMITS,
  type CrossModelReviewGuardMode,
  type CrossModelReviewRecord,
  type CrossModelReviewerSelection
} from './cross-model-review-types'

const ENGINE_FAMILY_ALIASES: readonly (readonly [RegExp, string])[] = [
  [/claude|anthropic/i, 'claude'],
  [/codex|openai|gpt/i, 'codex'],
  [/antigravity|agy/i, 'antigravity'],
  [/gemini|google/i, 'gemini'],
  [/qwen/i, 'qwen'],
  [/kimi|moonshot/i, 'kimi'],
  [/deepseek/i, 'deepseek'],
  [/minimax/i, 'minimax'],
  [/grok|xai/i, 'grok'],
  [/opencode/i, 'opencode'],
  [/codebuddy/i, 'codebuddy'],
  [/hermes/i, 'hermes']
]

/** 将引擎 ID/Provider/CLI 命令归一化到同一家族，防止同一模型以不同命名绕过跨模型校验。 */
export function normalizeReviewEngineFamily(raw: string | undefined | null): string {
  const value = (raw ?? '').trim().toLowerCase()
  if (!value) {
    return ''
  }
  for (const [pattern, family] of ENGINE_FAMILY_ALIASES) {
    if (pattern.test(value)) {
      return family
    }
  }
  return value.replace(/[^a-z0-9]+/g, '')
}

function knownModelFamily(name?: string): string {
  return name && ENGINE_FAMILY_ALIASES.some(([pattern]) => pattern.test(name))
    ? normalizeReviewEngineFamily(name)
    : ''
}

export function getModelEngineFamily(model: PipelineModelOption): string {
  return (
    knownModelFamily(model.modelName) ||
    normalizeReviewEngineFamily(model.cliId) ||
    normalizeReviewEngineFamily(model.provider) ||
    normalizeReviewEngineFamily(model.modelName) ||
    normalizeReviewEngineFamily(model.id)
  )
}

const DESKTOP_BRIDGE_MODEL_PATTERN = /(?:desktop[-_]?bridge|gemini[-_:]?desktop|gemini[-_:]?web)/i

export function isDesktopBridgeReviewIdentifier(raw: string | undefined | null): boolean {
  const value = (raw ?? '').trim()
  return value.length > 0 && DESKTOP_BRIDGE_MODEL_PATTERN.test(value)
}

export function isDesktopBridgeModelOption(
  model: Pick<PipelineModelOption, 'id' | 'label' | 'provider' | 'cliId' | 'modelName'>
): boolean {
  return [model.id, model.label, model.provider, model.cliId, model.modelName].some((field) =>
    isDesktopBridgeReviewIdentifier(field)
  )
}

export function selectCrossModelReviewer(params: {
  models: readonly PipelineModelOption[]
  authorAgentId: string
  authorModelName?: string
  preferredModelId?: string
}): CrossModelReviewerSelection {
  const candidates = params.models.filter(
    (m) => m.available && m.channel !== 'web' && !isDesktopBridgeModelOption(m)
  )
  const authorFamily =
    knownModelFamily(params.authorModelName) || normalizeReviewEngineFamily(params.authorAgentId)
  const families = new Set(candidates.map((m) => getModelEngineFamily(m)).filter(Boolean))

  if (params.preferredModelId) {
    const explicit = candidates.find((m) => m.id === params.preferredModelId)
    if (explicit) {
      const explicitFamily = getModelEngineFamily(explicit)
      return {
        selected: explicit,
        candidates,
        distinctEngineCount: families.size,
        sameEngineFallback: Boolean(authorFamily && explicitFamily === authorFamily)
      }
    }
  }

  const different = candidates.find((m) => {
    const family = getModelEngineFamily(m)
    return Boolean(family) && family !== authorFamily
  })
  if (different) {
    return {
      selected: different,
      candidates,
      distinctEngineCount: families.size,
      sameEngineFallback: false
    }
  }

  const fallback = candidates[0] ?? null
  return {
    selected: fallback,
    candidates,
    distinctEngineCount: families.size,
    sameEngineFallback: Boolean(fallback)
  }
}

function countFencedCodeLines(markdown: string): number {
  let total = 0
  const blocks = markdown.matchAll(/```[\w-]*\r?\n([\s\S]*?)```/g)
  for (const match of blocks) {
    const body = match[1] ?? ''
    total += body.split(/\r?\n/).filter((line) => line.trim().length > 0).length
  }
  return total
}

function looksLikeSubstantialPlanOrCodeAnswer(markdown: string): boolean {
  const text = markdown.trim()
  if (!text) {
    return false
  }
  if (countFencedCodeLines(text) >= 12) {
    return true
  }
  if (text.length < 400) {
    return false
  }
  const hasFileOrDiffCue =
    /(?:src\/|\.tsx?|\.jsx?|\.py|\.go|\.rs|\.css|diff --git|修改文件|改动清单|实施方案|架构)/i.test(
      text
    )
  const hasStructuredList = /(?:^|\n)\s*(?:[-*]|\d+\.)\s+/m.test(text)
  return hasFileOrDiffCue && hasStructuredList
}

/** 本地 0 Token 确定性触发规则：只在存在代码改动或实质方案时启动自动把关，避免普通问答烧额度。 */
export function shouldAutoTriggerCrossModelReview(params: {
  guardMode: CrossModelReviewGuardMode
  isAutoRepairTurn: boolean
  distinctEngineCount: number
  assistantMarkdown: string
  hasGitDiff: boolean
}): { shouldTrigger: boolean; reason: string } {
  if (params.guardMode === 'manual') {
    return { shouldTrigger: false, reason: 'manual_mode' }
  }
  if (params.isAutoRepairTurn) {
    return { shouldTrigger: false, reason: 'auto_repair_turn_fused' }
  }
  if (params.distinctEngineCount < 2) {
    return { shouldTrigger: false, reason: 'single_engine_paused' }
  }
  if (params.hasGitDiff) {
    return { shouldTrigger: true, reason: 'workspace_diff_detected' }
  }
  if (looksLikeSubstantialPlanOrCodeAnswer(params.assistantMarkdown)) {
    return { shouldTrigger: true, reason: 'substantial_code_or_plan' }
  }
  return { shouldTrigger: false, reason: 'casual_qa_skipped' }
}

export function countUrgentFindings(record: Pick<CrossModelReviewRecord, 'findings'>): number {
  return record.findings.filter((item) => item.severity === 'P0' || item.severity === 'P1').length
}

/** 全自动托管硬熔断：仅发现 P0/P1 且当前轮次未触发过自动修补时允许自动打回 1 轮。 */
export function shouldAutoRepairFromReview(params: {
  guardMode: CrossModelReviewGuardMode
  record: CrossModelReviewRecord
  autoRepairRoundsUsed: number
}): boolean {
  if (params.guardMode !== 'auto-repair') {
    return false
  }
  if (params.autoRepairRoundsUsed >= CROSS_MODEL_REVIEW_LIMITS.maxAutoRepairRoundsPerTurn) {
    return false
  }
  if (params.record.status !== 'done' || params.record.sameEngineFallback) {
    return false
  }
  if (params.record.verdict === 'pass') {
    return false
  }
  return countUrgentFindings(params.record) > 0
}

export function buildCrossModelRepairDraft(record: CrossModelReviewRecord): string {
  const header = `请针对以下跨模型只读评审意见（评委：${record.reviewerLabel}）逐项核查并给出修补方案：`
  const actionable = record.findings.filter(
    (item) => item.severity === 'P0' || item.severity === 'P1'
  )
  const list = actionable.length > 0 ? actionable : record.findings
  if (list.length === 0) {
    return [header, '', record.summary || record.rawMarkdown.slice(0, 1200)].join('\n')
  }
  const lines = [header, '']
  list.forEach((item, index) => {
    lines.push(`${index + 1}. [${item.severity}] ${item.title}`)
    if (item.detail) {
      lines.push(`   - 问题：${item.detail}`)
    }
    if (item.suggestion) {
      lines.push(`   - 建议：${item.suggestion}`)
    }
  })
  return lines.join('\n')
}
