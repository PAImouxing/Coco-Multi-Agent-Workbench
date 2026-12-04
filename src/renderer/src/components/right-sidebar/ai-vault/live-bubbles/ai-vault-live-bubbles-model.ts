import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import {
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'

export type AiVaultLiveBubbleKind = 'permission' | 'message'

export type AiVaultLiveBubbleStructuredSession = {
  sessionId: string
  worktreeId: string
  tabId: string
  executionHostId: ExecutionHostId | null
}

export type AiVaultLiveBubbleItem = {
  /** Stable per-event id so dismissing an old bubble never suppresses a new approval turn. */
  id: string
  paneKey: string
  kind: AiVaultLiveBubbleKind
  state: 'waiting' | 'blocked' | 'done'
  agentType: string
  title: string
  preview: string
  toolName: string | null
  timestamp: number
  worktreeId: string | null
  tabId: string | null
  leafId: string | null
  executionHostId: ExecutionHostId | null
  structuredSession: AiVaultLiveBubbleStructuredSession | null
}

export type AgentStatusEntriesSource =
  | { entries(): Iterable<[string, AgentStatusEntry]> }
  | Readonly<Record<string, AgentStatusEntry>>

export type AppleBubbleStackSlice = {
  visibleItems: readonly AiVaultLiveBubbleItem[]
  stackedCount: number
  permissionCount: number
  messageCount: number
}

/** Recent completed replies stay visible as Apple message bubbles for 10 minutes unless dismissed. */
export const RECENT_MESSAGE_BUBBLE_WINDOW_MS = 10 * 60 * 1000

const MAX_BUBBLE_PREVIEW_CHARS = 140
const MAX_BUBBLE_TITLE_CHARS = 64

export function parseBubblePaneKey(paneKey: string): {
  tabId: string | null
  leafId: string | null
} {
  const separator = paneKey.indexOf(':')
  if (separator <= 0) {
    return { tabId: null, leafId: null }
  }
  const tabId = paneKey.slice(0, separator).trim()
  const leafId = paneKey.slice(separator + 1).trim()
  return {
    tabId: tabId || null,
    leafId: leafId || null
  }
}

function compactSingleLine(value: string | null | undefined, maxChars: number): string {
  if (!value) {
    return ''
  }
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    return ''
  }
  if (normalized.length <= maxChars) {
    return normalized
  }
  return `${normalized.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

function findMatchingStructuredTab(
  unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[]>>,
  entry: AgentStatusEntry,
  tabId: string | null
): Tab | null {
  const candidateWorktrees = entry.worktreeId
    ? [
        entry.worktreeId,
        ...Object.keys(unifiedTabsByWorktree).filter((id) => id !== entry.worktreeId)
      ]
    : Object.keys(unifiedTabsByWorktree)

  for (const worktreeId of candidateWorktrees) {
    const tabs = unifiedTabsByWorktree[worktreeId]
    if (!tabs || tabs.length === 0) {
      continue
    }
    for (const tab of tabs) {
      if (tab.contentType !== 'agent-session') {
        continue
      }
      if (tabId && tab.id === tabId) {
        return tab
      }
      if (entry.orcaSessionId && tab.entityId === entry.orcaSessionId) {
        return tab
      }
    }
  }
  return null
}

function formatAgentFallbackTitle(agentType: string): string {
  const normalized = agentType.trim().toLowerCase()
  if (!normalized || normalized === 'unknown') {
    return 'Agent'
  }
  if (normalized === 'antigravity') {
    return 'Antigravity'
  }
  if (normalized === 'claude') {
    return 'Claude'
  }
  if (normalized === 'codex') {
    return 'Codex'
  }
  if (normalized === 'gemini') {
    return 'Gemini'
  }
  return agentType.charAt(0).toUpperCase() + agentType.slice(1)
}

function isEntriesIterable(
  source: AgentStatusEntriesSource
): source is { entries(): Iterable<[string, AgentStatusEntry]> } {
  return 'entries' in source && typeof source.entries === 'function'
}

function readStatusEntries(
  source: AgentStatusEntriesSource
): Iterable<readonly [string, AgentStatusEntry]> {
  if (isEntriesIterable(source)) {
    return source.entries()
  }
  return Object.entries(source)
}

function toExecutionHostId(value: string | null | undefined): ExecutionHostId | null {
  if (!value) {
    return null
  }
  const parsed = parseExecutionHostId(value)
  return parsed ? parsed.id : null
}

export function buildAiVaultLiveBubbles({
  agentStatusByPaneKey,
  unifiedTabsByWorktree,
  dismissedIds,
  now = Date.now(),
  recentMessageWindowMs = RECENT_MESSAGE_BUBBLE_WINDOW_MS
}: {
  agentStatusByPaneKey: AgentStatusEntriesSource
  unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[]>>
  dismissedIds?: ReadonlySet<string>
  now?: number
  recentMessageWindowMs?: number
}): AiVaultLiveBubbleItem[] {
  const items: AiVaultLiveBubbleItem[] = []

  for (const [paneKey, entry] of readStatusEntries(agentStatusByPaneKey)) {
    if (!entry || entry.orchestration !== undefined || entry.restoredUnconfirmed) {
      continue
    }

    const bubbleState: 'waiting' | 'blocked' | 'done' | null =
      entry.state === 'waiting' || entry.state === 'blocked'
        ? entry.state
        : entry.state === 'done' && entry.sessionBoundary !== true && entry.interrupted !== true
          ? 'done'
          : null

    if (bubbleState === null) {
      continue
    }

    const isPermission = bubbleState === 'waiting' || bubbleState === 'blocked'
    const timestamp = isPermission
      ? entry.stateStartedAt || entry.updatedAt
      : (entry.turnEndedAt ?? entry.updatedAt)

    if (!isPermission && now - timestamp > recentMessageWindowMs) {
      continue
    }

    const id = `${paneKey}:${bubbleState}:${timestamp}`
    if (dismissedIds?.has(id)) {
      continue
    }

    const parsedPane = parseBubblePaneKey(paneKey)
    const tabId = entry.tabId ?? parsedPane.tabId
    const leafId = parsedPane.leafId
    const structuredTab = findMatchingStructuredTab(unifiedTabsByWorktree, entry, tabId)
    const agentType = entry.agentType ?? 'unknown'

    const title =
      compactSingleLine(
        structuredTab?.customLabel ?? structuredTab?.label,
        MAX_BUBBLE_TITLE_CHARS
      ) ||
      compactSingleLine(entry.terminalTitle, MAX_BUBBLE_TITLE_CHARS) ||
      compactSingleLine(entry.prompt, MAX_BUBBLE_TITLE_CHARS) ||
      formatAgentFallbackTitle(agentType)

    const preview = isPermission
      ? compactSingleLine(entry.toolInput, MAX_BUBBLE_PREVIEW_CHARS) ||
        compactSingleLine(entry.lastAssistantMessage, MAX_BUBBLE_PREVIEW_CHARS) ||
        compactSingleLine(entry.prompt, MAX_BUBBLE_PREVIEW_CHARS)
      : compactSingleLine(entry.lastCompletedAssistantMessage, MAX_BUBBLE_PREVIEW_CHARS) ||
        compactSingleLine(entry.lastAssistantMessage, MAX_BUBBLE_PREVIEW_CHARS) ||
        compactSingleLine(entry.prompt, MAX_BUBBLE_PREVIEW_CHARS)

    const executionHostId = structuredTab?.executionHostId ?? toExecutionHostId(entry.connectionId)

    items.push({
      id,
      paneKey,
      kind: isPermission ? 'permission' : 'message',
      state: bubbleState,
      agentType,
      title,
      preview,
      toolName: entry.toolName?.trim() || null,
      timestamp,
      worktreeId: structuredTab?.worktreeId ?? entry.worktreeId ?? null,
      tabId: structuredTab?.id ?? tabId,
      leafId,
      executionHostId,
      structuredSession: structuredTab
        ? {
            sessionId: structuredTab.entityId,
            worktreeId: structuredTab.worktreeId,
            tabId: structuredTab.id,
            executionHostId: structuredTab.executionHostId ?? null
          }
        : null
    })
  }

  items.sort((left, right) => {
    if (left.kind !== right.kind) {
      return left.kind === 'permission' ? -1 : 1
    }
    if (left.timestamp !== right.timestamp) {
      return right.timestamp - left.timestamp
    }
    return left.paneKey.localeCompare(right.paneKey)
  })

  return items
}

/** Collects only non-permission message bubble ids so clearing messages never drops live approvals. */
export function collectDismissibleMessageIds(items: readonly AiVaultLiveBubbleItem[]): string[] {
  const ids: string[] = []
  for (const item of items) {
    if (item.kind === 'message') {
      ids.push(item.id)
    }
  }
  return ids
}

export function sliceAppleBubbleStack(
  items: readonly AiVaultLiveBubbleItem[],
  expanded: boolean,
  maxCollapsedVisible = 3
): AppleBubbleStackSlice {
  let permissionCount = 0
  let messageCount = 0
  for (const item of items) {
    if (item.kind === 'permission') {
      permissionCount += 1
    } else {
      messageCount += 1
    }
  }
  const visibleItems = expanded ? items : items.slice(0, Math.max(1, maxCollapsedVisible))
  const stackedCount = expanded ? 0 : Math.max(0, items.length - 1)
  return {
    visibleItems,
    stackedCount,
    permissionCount,
    messageCount
  }
}
