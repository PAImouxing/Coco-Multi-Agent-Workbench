export type GeminiDesktopModelTier = 'auto' | 'helium' | 'neon' | 'carbon'

export type GeminiDesktopUiMode = 'chat' | 'task'

export type GeminiDesktopPageView = 'chat' | 'task' | 'non_chat_page' | 'unknown'

export type GeminiDesktopModelOption = {
  id: string
  label: string
  description?: string
  selected: boolean
  tier?: GeminiDesktopModelTier
}

export type GeminiDesktopThinkingOption = {
  id: string
  label: string
  selected: boolean
}

export type GeminiDesktopControlsSnapshot = {
  processInstanceId: string
  uiMode?: GeminiDesktopUiMode
  pageView?: GeminiDesktopPageView
  currentModel: string
  models: GeminiDesktopModelOption[]
  thinkingLevel?: string
  thinkingLevels: GeminiDesktopThinkingOption[]
  deepResearchEnabled: boolean
  deepResearchAvailable: boolean
  foregroundUnchanged: boolean
}

export type GeminiDesktopInteractiveCardKind =
  | 'research_plan'
  | 'structured_question'
  | 'dismissible_notice'
  | 'sensitive_confirm'
  | 'unknown_dialog'

export type GeminiDesktopInteractiveCardActionKind =
  | 'primary'
  | 'secondary'
  | 'dismiss'
  | 'option'
  | 'submit'

export type GeminiDesktopInteractiveCardAction = {
  name: string
  label: string
  kind: GeminiDesktopInteractiveCardActionKind
  index?: number
  selected?: boolean
}

export type GeminiDesktopInteractiveCard = {
  fingerprint: string
  kind: GeminiDesktopInteractiveCardKind
  title: string
  body: string
  steps?: string[]
  actions: GeminiDesktopInteractiveCardAction[]
  allowsCustomInput?: boolean
  customInputPlaceholder?: string
  highRisk?: boolean
}

export type GeminiDesktopControlActionResult =
  | {
      ok: true
      controls: GeminiDesktopControlsSnapshot
      foregroundUnchanged: boolean
    }
  | {
      ok: false
      code: string
      message: string
      foregroundUnchanged?: boolean
    }

export type GeminiDesktopCardActionResult =
  | {
      ok: true
      foregroundUnchanged: boolean
      transcriptFingerprint?: string
      interactiveCards?: GeminiDesktopInteractiveCard[]
    }
  | {
      ok: false
      code: string
      message: string
      foregroundUnchanged?: boolean
    }

const FORBIDDEN_CARD_ACTION_PATTERNS: readonly RegExp[] = [
  /always\s*allow/i,
  /always\s*permit/i,
  /always\s*approve/i,
  /allow\s*always/i,
  /remember\s*(my\s*)?(choice|decision)/i,
  /don['’]t\s*ask\s*again/i,
  /始终允许/,
  /总是允许/,
  /永久允许/,
  /一律允许/,
  /记住此?选择/,
  /不再询问/
]

/** Rejects persistent auto-approval buttons so mirrored confirmation cards never offer one-click "Always allow". */
export function isForbiddenGeminiCardActionName(name: string): boolean {
  const normalized = name.trim()
  if (!normalized) {
    return true
  }
  return FORBIDDEN_CARD_ACTION_PATTERNS.some((pattern) => pattern.test(normalized))
}

export function sanitizeGeminiInteractiveCard(
  card: GeminiDesktopInteractiveCard
): GeminiDesktopInteractiveCard | null {
  const actions = card.actions.filter(
    (action) =>
      typeof action.name === 'string' &&
      !isForbiddenGeminiCardActionName(action.name) &&
      !isForbiddenGeminiCardActionName(action.label)
  )
  if (actions.length === 0) {
    return null
  }
  return {
    ...card,
    title: card.title.trim().slice(0, 160),
    body: card.body.trim().slice(0, 1200),
    ...(card.steps && card.steps.length > 0
      ? {
          steps: card.steps
            .map((s) => s.trim().slice(0, 240))
            .filter(Boolean)
            .slice(0, 20)
        }
      : {}),
    actions
  }
}
