import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { AgentSessionOptionChoice } from '../../../../shared/agent-session/agent-session-wire'
import type {
  CatalogModel,
  CatalogOption
} from '../../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-types'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { isFastServiceTier } from '../../../../shared/agent-session/options/model-catalog/structured-agent-session-discovered-model'
import { structuredAgentSessionSeedCatalog } from '../../../../shared/agent-session/options/model-catalog/structured-agent-session-seed-catalog'
import type {
  SessionOptionDescriptor,
  SessionOptionDisabledReason,
  SessionOptionSelectChoice
} from '../../../../shared/native-chat/input/native-chat-session-options'
import type { AgentDiscoveredCatalogEntry } from '@/components/team-preset/useTeamAgentModelCatalog'
import { DEFAULT_MODEL_SENTINEL } from './coco-codex-shell-types'
export { pickSupportedEffort } from './coco-thinking-effort'
export { readLiveEffortValue, resolveDefaultCatalogModelId } from './coco-send-model-guard'

export type FastModeWireCapability =
  | { supported: false }
  | { supported: true; optionId: 'serviceTier'; fastValue: string; standardValue: string }
  | { supported: true; optionId: 'fastMode'; fastValue: 'true'; standardValue: 'false' }

export type CocoAgentComposerCapabilities = {
  supportsEffort: boolean
  supportedEfforts: readonly string[]
  defaultEffort?: string
  effortSettable?: boolean
  effortDisabledReason?: SessionOptionDisabledReason
  fastMode: FastModeWireCapability
  fastModeSettable?: boolean
  fastModeDisabledReason?: SessionOptionDisabledReason
}

const UNSUPPORTED_CAPABILITIES: CocoAgentComposerCapabilities = {
  supportsEffort: false,
  supportedEfforts: [],
  fastMode: { supported: false }
}

const STANDARD_SERVICE_TIER = 'default'

function dedupeValues(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values) {
    const clean = raw.trim()
    if (!clean || seen.has(clean)) {
      continue
    }
    seen.add(clean)
    out.push(clean)
  }
  return out
}

function isPriorityServiceTier(choice: Pick<AgentSessionOptionChoice, 'label' | 'value'>): boolean {
  return choice.value.toLowerCase() === 'priority' || choice.label.toLowerCase() === 'priority'
}

function resolveServiceTierCapability(
  choices: readonly Pick<SessionOptionSelectChoice, 'label' | 'value'>[],
  allowImplicitDefaultReset = false
): FastModeWireCapability {
  if (choices.length === 0) {
    return { supported: false }
  }
  // Only accept explicitly declared accelerated tiers; never infer unknown tiers (e.g. 'batch') as Fast.
  const fastChoice =
    choices.find((choice) => isFastServiceTier(choice)) ??
    choices.find((choice) => isPriorityServiceTier(choice))
  if (!fastChoice) {
    return { supported: false }
  }
  const standardChoice = choices.find((choice) => {
    const lower = choice.value.toLowerCase()
    return lower === STANDARD_SERVICE_TIER || lower === 'standard'
  })
  // model.serviceTiers only lists extra tiers while Orca's serviceTierOption always prepends 'default'.
  const standardValue =
    standardChoice?.value ?? (allowImplicitDefaultReset ? STANDARD_SERVICE_TIER : null)
  if (!standardValue) {
    return { supported: false }
  }
  return {
    supported: true,
    optionId: 'serviceTier',
    fastValue: fastChoice.value,
    standardValue
  }
}

function matchEffortInList(
  candidate: string | null | undefined,
  supportedEfforts: readonly string[]
): string | undefined {
  const clean = candidate?.trim().toLowerCase() ?? ''
  if (!clean) {
    return undefined
  }
  return supportedEfforts.find((effort) => effort.trim().toLowerCase() === clean)
}

function resolveFromOptionList(
  items: readonly (Pick<SessionOptionDescriptor | CatalogOption, 'id' | 'kind'> & {
    settable?: boolean
    disabledReason?: SessionOptionDisabledReason
  })[],
  effortsKnown?: false
): CocoAgentComposerCapabilities {
  const effortItem = items.find((item) => item.id === 'effort' && item.kind.type === 'select')
  const supportedEfforts =
    effortsKnown === false || !effortItem || effortItem.kind.type !== 'select'
      ? []
      : dedupeValues(effortItem.kind.choices.map((choice) => String(choice.value)))
  const rawDefaultEffort =
    effortItem && effortItem.kind.type === 'select'
      ? 'currentValue' in effortItem.kind
        ? effortItem.kind.currentValue
        : 'defaultValue' in effortItem.kind
          ? effortItem.kind.defaultValue
          : undefined
      : undefined
  const defaultEffort = matchEffortInList(
    typeof rawDefaultEffort === 'string' ? rawDefaultEffort : undefined,
    supportedEfforts
  )
  const effortSettable = effortItem && effortItem.settable === false ? false : undefined
  const effortDisabledReason = effortSettable === false ? effortItem?.disabledReason : undefined

  let fastMode: FastModeWireCapability = { supported: false }
  const speedItem =
    items.find((item) => item.id === 'serviceTier' && item.kind.type === 'select') ??
    items.find((item) => item.id === 'fastMode' && item.kind.type === 'boolean')
  if (speedItem?.id === 'serviceTier' && speedItem.kind.type === 'select') {
    fastMode = resolveServiceTierCapability(
      speedItem.kind.choices.map((c) => ({ value: String(c.value), label: c.label }))
    )
  } else if (speedItem?.id === 'fastMode' && speedItem.kind.type === 'boolean') {
    fastMode = { supported: true, optionId: 'fastMode', fastValue: 'true', standardValue: 'false' }
  }
  const fastModeSettable = fastMode.supported && speedItem?.settable === false ? false : undefined
  const fastModeDisabledReason = fastModeSettable === false ? speedItem?.disabledReason : undefined
  return {
    supportsEffort: supportedEfforts.length > 0,
    supportedEfforts,
    ...(defaultEffort ? { defaultEffort } : {}),
    ...(effortSettable === false ? { effortSettable } : {}),
    ...(effortDisabledReason ? { effortDisabledReason } : {}),
    fastMode,
    ...(fastModeSettable === false ? { fastModeSettable } : {}),
    ...(fastModeDisabledReason ? { fastModeDisabledReason } : {})
  }
}

function matchCatalogModel<
  T extends { id: string; isDefault?: boolean; resolvedModel?: string | null }
>(models: readonly T[], selectedModelId?: string | null): T | undefined {
  if (models.length === 0) {
    return undefined
  }
  const cleanId = selectedModelId?.trim() ?? ''
  if (!cleanId || cleanId === DEFAULT_MODEL_SENTINEL) {
    // Why: never guess models[0] when `withoutNamedDefault()` cleared all isDefault flags.
    return models.find((model) => model.isDefault === true)
  }
  // Never fall back to the default model when the user explicitly chose an unknown model id.
  return models.find((model) => model.id === cleanId || model.resolvedModel === cleanId)
}

function resolveFromDiscoveredCatalog(
  catalog: AgentDiscoveredCatalogEntry,
  selectedModelId?: string | null
): CocoAgentComposerCapabilities | null {
  const model: AgentSessionModelOption | undefined = matchCatalogModel(
    catalog.models,
    selectedModelId
  )
  if (!model) {
    return null
  }

  const supportedEfforts =
    model.effortsKnown === false
      ? []
      : dedupeValues([
          ...(model.efforts ?? []).map((choice) => choice.value),
          ...(model.chatEfforts ?? []).map((choice) => choice.value)
        ])

  let fastMode: FastModeWireCapability = { supported: false }
  if (catalog.fastModeSupport?.supported !== false) {
    if (model.serviceTiers && model.serviceTiers.length > 0) {
      fastMode = resolveServiceTierCapability(model.serviceTiers, true)
    } else if (model.supportsFastMode === true) {
      fastMode = {
        supported: true,
        optionId: 'fastMode',
        fastValue: 'true',
        standardValue: 'false'
      }
    }
  }

  const defaultEffort = matchEffortInList(
    model.defaultEffort ?? model.declaredDefaultEffort ?? undefined,
    supportedEfforts
  )

  return {
    supportsEffort: supportedEfforts.length > 0,
    supportedEfforts,
    ...(defaultEffort ? { defaultEffort } : {}),
    fastMode
  }
}

function resolveFromSeedCatalog(
  tuiAgent: TuiAgent,
  selectedModelId?: string | null
): CocoAgentComposerCapabilities {
  const seed = structuredAgentSessionSeedCatalog(tuiAgent)
  const cleanId = selectedModelId?.trim() ?? ''
  const matchedModel: CatalogModel | undefined =
    !cleanId || cleanId === DEFAULT_MODEL_SENTINEL
      ? seed.models.find((model) => model.isDefault === true)
      : seed.models.find((model) => model.id === cleanId || model.resolvedModel === cleanId)
  if (matchedModel) {
    return resolveFromOptionList(matchedModel.options, matchedModel.effortsKnown)
  }
  // Unknown explicit models must never inherit guessed effort or fastMode capabilities.
  return UNSUPPORTED_CAPABILITIES
}

function liveSnapshotMatchesModel(
  snapshot: readonly SessionOptionDescriptor[],
  selectedModelId?: string | null
): boolean {
  const cleanId = selectedModelId?.trim() ?? ''
  if (!cleanId || cleanId === DEFAULT_MODEL_SENTINEL) {
    return true
  }
  const modelOption = snapshot.find((item) => item.id === 'model' && item.kind.type === 'select')
  if (!modelOption || modelOption.kind.type !== 'select') {
    return false
  }
  const current = modelOption.kind.currentValue?.trim() ?? ''
  return current.length > 0 && current === cleanId
}

export function resolveCocoComposerCapabilities(input: {
  tuiAgent: TuiAgent | null
  selectedModelId?: string | null
  catalog?: AgentDiscoveredCatalogEntry | null
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null
}): CocoAgentComposerCapabilities {
  if (
    input.liveOptionSnapshot &&
    input.liveOptionSnapshot.length > 0 &&
    liveSnapshotMatchesModel(input.liveOptionSnapshot, input.selectedModelId)
  ) {
    return resolveFromOptionList(input.liveOptionSnapshot)
  }
  if (input.catalog != null) {
    // Once a real catalog has been discovered (even if empty), never fall back to seed defaults.
    return (
      resolveFromDiscoveredCatalog(input.catalog, input.selectedModelId) ?? UNSUPPORTED_CAPABILITIES
    )
  }
  if (input.tuiAgent) {
    return resolveFromSeedCatalog(input.tuiAgent, input.selectedModelId)
  }
  return UNSUPPORTED_CAPABILITIES
}

export function readLiveFastModeActive(
  capabilities: CocoAgentComposerCapabilities,
  liveOptionSnapshot?: readonly SessionOptionDescriptor[] | null,
  selectedModelId?: string | null
): boolean | null {
  if (
    !capabilities.fastMode.supported ||
    !liveOptionSnapshot ||
    liveOptionSnapshot.length === 0 ||
    !liveSnapshotMatchesModel(liveOptionSnapshot, selectedModelId)
  ) {
    return null
  }
  if (capabilities.fastMode.optionId === 'fastMode') {
    const descriptor = liveOptionSnapshot.find(
      (item) => item.id === 'fastMode' && item.kind.type === 'boolean'
    )
    if (!descriptor || descriptor.kind.type !== 'boolean' || descriptor.valueSource === 'unknown') {
      return null
    }
    return descriptor.kind.currentValue
  }
  const descriptor = liveOptionSnapshot.find(
    (item) => item.id === 'serviceTier' && item.kind.type === 'select'
  )
  if (
    !descriptor ||
    descriptor.kind.type !== 'select' ||
    descriptor.valueSource === 'unknown' ||
    !descriptor.kind.currentValue
  ) {
    return null
  }
  return descriptor.kind.currentValue === capabilities.fastMode.fastValue
}
