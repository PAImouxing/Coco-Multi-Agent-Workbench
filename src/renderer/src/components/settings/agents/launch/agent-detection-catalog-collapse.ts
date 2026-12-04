export type AgentCatalogSectionKey = 'installed' | 'available'

export type AgentCatalogCollapseState = {
  installed: boolean
  available: boolean
}

const AGENT_CATALOG_COLLAPSE_STORAGE_KEY = 'coco:settings:agent-catalog-collapse:v1'

export const DEFAULT_AGENT_CATALOG_COLLAPSE: AgentCatalogCollapseState = {
  installed: false,
  available: true
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseAgentCatalogCollapseState(raw: string | null): AgentCatalogCollapseState {
  if (!raw) {
    return { ...DEFAULT_AGENT_CATALOG_COLLAPSE }
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isPlainRecord(parsed)) {
      return { ...DEFAULT_AGENT_CATALOG_COLLAPSE }
    }
    return {
      installed:
        typeof parsed.installed === 'boolean'
          ? parsed.installed
          : DEFAULT_AGENT_CATALOG_COLLAPSE.installed,
      available:
        typeof parsed.available === 'boolean'
          ? parsed.available
          : DEFAULT_AGENT_CATALOG_COLLAPSE.available
    }
  } catch {
    return { ...DEFAULT_AGENT_CATALOG_COLLAPSE }
  }
}

export function serializeAgentCatalogCollapseState(state: AgentCatalogCollapseState): string {
  return JSON.stringify({
    installed: state.installed,
    available: state.available
  })
}

export function toggleAgentCatalogCollapseSection(
  state: AgentCatalogCollapseState,
  section: AgentCatalogSectionKey
): AgentCatalogCollapseState {
  return {
    ...state,
    [section]: !state[section]
  }
}

export function resolveEffectiveAgentCatalogCollapsed({
  collapsed,
  hasForcedExpandedRow
}: {
  collapsed: boolean
  hasForcedExpandedRow: boolean
}): boolean {
  if (hasForcedExpandedRow) {
    return false
  }
  return collapsed
}

export function readAgentCatalogCollapseState(): AgentCatalogCollapseState {
  try {
    return parseAgentCatalogCollapseState(
      window.localStorage.getItem(AGENT_CATALOG_COLLAPSE_STORAGE_KEY)
    )
  } catch {
    return { ...DEFAULT_AGENT_CATALOG_COLLAPSE }
  }
}

export function writeAgentCatalogCollapseState(state: AgentCatalogCollapseState): void {
  try {
    window.localStorage.setItem(
      AGENT_CATALOG_COLLAPSE_STORAGE_KEY,
      serializeAgentCatalogCollapseState(state)
    )
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
