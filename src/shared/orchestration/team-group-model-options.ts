import type { AgentType } from '../agent-status/contracts/agent-status-types'
import {
  findCatalogModel,
  getAgentSessionOptionCatalog
} from '../agent-session/options/agent-session-option-catalog'
import type { CatalogOption } from '../agent-session/options/catalog-providers/agent-session-option-catalog-types'
import type { BotLaunch } from '../bots/bot-launch'

export type TeamAgentModelChoice = {
  id: string
  label: string
}

export type TeamAgentEffortChoice = {
  value: string
  label: string
}

export function cleanOptionalText(value: string | undefined | null): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function asAgentType(agentId: string): AgentType | null {
  const clean = agentId.trim()
  if (clean.length === 0) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: getAgentSessionOptionCatalog performs a safe optional lookup and returns null for unknown ids.
  return clean as AgentType
}

function extractEffortChoices(
  options: readonly CatalogOption[] | undefined
): TeamAgentEffortChoice[] {
  const effortOption = options?.find(
    (opt) => opt.id === 'effort' || opt.category === 'thought_level'
  )
  if (!effortOption || effortOption.kind.type !== 'select') {
    return []
  }
  return effortOption.kind.choices.map((choice) => ({
    value: String(choice.value),
    label: choice.label
  }))
}

export function resolveTeamAgentModelOptions(
  agentId: string,
  discoveredModels?: readonly TeamAgentModelChoice[],
  currentModelId?: string
): TeamAgentModelChoice[] {
  const byId = new Map<string, TeamAgentModelChoice>()
  const agent = asAgentType(agentId)
  const catalog = agent ? getAgentSessionOptionCatalog(agent) : null

  for (const model of catalog?.models ?? []) {
    if (model.id.trim()) {
      byId.set(model.id, { id: model.id, label: model.label || model.id })
    }
  }
  for (const model of discoveredModels ?? []) {
    if (model.id.trim()) {
      byId.set(model.id, { id: model.id, label: model.label || model.id })
    }
  }

  const saved = cleanOptionalText(currentModelId)
  if (saved && !byId.has(saved)) {
    byId.set(saved, { id: saved, label: saved })
  }

  return Array.from(byId.values())
}

export function resolveTeamAgentEffortChoices(
  agentId: string,
  modelId?: string
): TeamAgentEffortChoice[] {
  const agent = asAgentType(agentId)
  const catalog = agent ? getAgentSessionOptionCatalog(agent) : null
  if (!catalog) {
    return []
  }
  const cleanModel = cleanOptionalText(modelId)
  if (cleanModel) {
    const matched = findCatalogModel(catalog, cleanModel)
    const fromModel = extractEffortChoices(matched?.options)
    if (fromModel.length > 0) {
      return fromModel
    }
  }
  const fromUnknown = extractEffortChoices(catalog.unknownModelOptions)
  if (fromUnknown.length > 0) {
    return fromUnknown
  }
  const firstModelEffort = extractEffortChoices(catalog.models[0]?.options)
  return firstModelEffort
}

export function buildBotLaunchFromModelEffort(
  modelId?: string,
  effort?: string
): BotLaunch | undefined {
  const cleanModel = cleanOptionalText(modelId)
  const cleanEffort = cleanOptionalText(effort)
  if (!cleanModel && !cleanEffort) {
    return undefined
  }
  return {
    ...(cleanModel ? { model: cleanModel } : {}),
    ...(cleanEffort ? { options: { effort: cleanEffort } } : {})
  }
}

export function formatTeamAgentModelSummary(
  agentId: string,
  modelId?: string,
  effort?: string
): string {
  const parts = [agentId, cleanOptionalText(modelId), cleanOptionalText(effort)].filter(
    (part): part is string => Boolean(part)
  )
  return parts.join(' · ')
}
