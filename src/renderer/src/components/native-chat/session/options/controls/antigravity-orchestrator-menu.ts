import type { SessionOptionSelectChoice } from '../../../../../../../shared/native-chat/input/native-chat-session-options'

export type AntigravityOrchestratorMenuItem = {
  choice: SessionOptionSelectChoice
  rawInner: string
  displayName: string
}

export type AntigravityOrchestratorPartition = {
  orchestratorItems: AntigravityOrchestratorMenuItem[]
  regularChoices: SessionOptionSelectChoice[]
}

export type SubmenuRect = {
  left: number
  right: number
  top: number
  bottom: number
}

export type SubmenuPlacementResult = {
  left: number
  top: number
  placement: 'right' | 'left'
}

const ORCHESTRATOR_PATTERN = /^Orchestrator\s*\(([^)]+)\)$/i

const FRIENDLY_PLANNER_NAMES: Readonly<Record<string, string>> = {
  neon: 'Gemini 4 Neon',
  carbon: 'Gemini 4 Carbon',
  argon: 'Gemini 4 Argon',
  hydrogen: 'Gemini 4 Hydrogen'
}

export function formatOrchestratorInnerName(rawInner: string): string {
  const trimmed = rawInner.trim()
  return FRIENDLY_PLANNER_NAMES[trimmed.toLowerCase()] ?? trimmed
}

/** Extracts `Orchestrator (Neon / Carbon / Argon)` entries returned by official `agy acp`. */
export function parseAntigravityOrchestratorChoice(
  choice: SessionOptionSelectChoice,
  resolvedLabel: string
): AntigravityOrchestratorMenuItem | null {
  const match =
    ORCHESTRATOR_PATTERN.exec(choice.value.trim()) ??
    ORCHESTRATOR_PATTERN.exec(resolvedLabel.trim())
  if (!match?.[1]) {
    return null
  }
  const rawInner = match[1].trim()
  if (!rawInner) {
    return null
  }
  return {
    choice,
    rawInner,
    displayName: formatOrchestratorInnerName(rawInner)
  }
}

export function partitionAntigravityOrchestratorChoices(
  choices: readonly SessionOptionSelectChoice[],
  resolveLabel: (choice: SessionOptionSelectChoice) => string
): AntigravityOrchestratorPartition {
  const orchestratorItems: AntigravityOrchestratorMenuItem[] = []
  const regularChoices: SessionOptionSelectChoice[] = []
  for (const choice of choices) {
    const parsed = parseAntigravityOrchestratorChoice(choice, resolveLabel(choice))
    if (parsed) {
      orchestratorItems.push(parsed)
    } else {
      regularChoices.push(choice)
    }
  }
  return { orchestratorItems, regularChoices }
}

/** Places submenu to the right of the parent popover; flips left automatically when space is tight. */
export function computeOrchestratorSubmenuPosition(input: {
  parentRect: SubmenuRect
  rowRect: SubmenuRect
  viewportWidth: number
  viewportHeight: number
  submenuWidth?: number
  submenuHeight?: number
  gap?: number
  margin?: number
}): SubmenuPlacementResult {
  const submenuWidth = input.submenuWidth ?? 268
  const submenuHeight = input.submenuHeight ?? 248
  const gap = input.gap ?? 8
  const margin = input.margin ?? 12

  const canPlaceRight = input.parentRect.right + gap + submenuWidth <= input.viewportWidth - margin
  const placement: 'right' | 'left' = canPlaceRight ? 'right' : 'left'
  const rawLeft = canPlaceRight
    ? input.parentRect.right + gap
    : input.parentRect.left - submenuWidth - gap
  const maxLeft = Math.max(margin, input.viewportWidth - submenuWidth - margin)
  const left = Math.max(margin, Math.min(maxLeft, Math.round(rawLeft)))

  const maxTop = Math.max(margin, input.viewportHeight - submenuHeight - margin)
  const top = Math.max(margin, Math.min(maxTop, Math.round(input.rowRect.top - 8)))

  return { left, top, placement }
}

export const ORCHESTRATOR_EFFORT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'xhigh', label: '超高' }
]

const ORCHESTRATOR_EFFORT_LABELS: Readonly<Record<string, string>> = {
  none: '不思考',
  minimal: '极低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最高'
}

export const ORCHESTRATOR_PLANNER_PRESETS: readonly string[] = [
  'Gemini 4 Neon',
  'Gemini 4 Carbon',
  'Gemini 4 Argon',
  'Claude Opus 5.5'
]

export const ORCHESTRATOR_EXECUTOR_PRESETS: readonly string[] = [
  'Gemini 4 Hydrogen',
  'Gemini 4 Neon',
  'Claude Sonnet 5.5'
]

export function formatOrchestratorEffortLabel(effort: string | undefined): string {
  const trimmed = effort?.trim()
  if (!trimmed) {
    return '中'
  }
  return ORCHESTRATOR_EFFORT_LABELS[trimmed.toLowerCase()] ?? trimmed
}
