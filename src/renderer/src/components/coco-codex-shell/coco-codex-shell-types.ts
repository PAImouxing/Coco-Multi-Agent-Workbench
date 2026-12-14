import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import {
  TUI_AGENT_CONFIG,
  getTuiAgentLaunchCommand,
  isTuiAgent
} from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { tuiAgentDisplayName } from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import { isTuiAgentEnabled } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { BotPipelineDefinition } from '../../../../shared/pipelines/pipeline-types'
import type { CrossModelReviewGuardMode } from '../../../../shared/pipelines/cross-model-review-types'
import type { CocoSettingsTabId } from './coco-settings-helper'

export const DEFAULT_MODEL_SENTINEL = '__cli_default__'
export const DEFAULT_SIDEBAR_WIDTH = 224
export const MIN_SIDEBAR_WIDTH = 180
export const MAX_SIDEBAR_WIDTH = 460

export function clampCocoSidebarWidth(width: number, viewportWidth?: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_SIDEBAR_WIDTH
  }
  const viewportMax =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.max(MIN_SIDEBAR_WIDTH, Math.floor(viewportWidth * 0.45))
      : MAX_SIDEBAR_WIDTH
  const upper = Math.min(MAX_SIDEBAR_WIDTH, viewportMax)
  return Math.round(Math.max(MIN_SIDEBAR_WIDTH, Math.min(upper, width)))
}

export type CocoShellSection = 'chat' | 'team' | 'tasks' | 'automations' | 'customize' | 'settings'
export type CocoTeamArea = 'group' | 'pipeline'
export type CocoCustomizeTabId = 'skills' | 'plugins'
export type CocoAgentKind = 'cli' | 'web'
export type CocoAgentIconKind = 'claude' | 'codex' | 'antigravity' | 'gemini' | 'custom'
export type CocoDrawerKind = 'diff' | 'terminal' | 'preview' | 'native-chat' | 'review' | null
export type CocoThinkingLevel = '低' | '中' | '高'
export type CocoPermissionMode = 'approve' | 'auto'

export type CocoAttachedFile = {
  name: string
  path: string
  hasAbsolutePath: boolean
}

export type CocoChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  agentId: string
  model: string
  createdAt: number
}

export type CocoAgentEntry = {
  id: string
  name: string
  kind: CocoAgentKind
  iconKind: CocoAgentIconKind
  badgeText?: string
  commandOrUrl?: string
  description?: string
  builtIn: boolean
  defaultModel: string
}

export type CocoRecentSession = {
  id: string
  title: string
  agentId: string
  worktreeId?: string
  branch?: string
  nativeTabId?: string
  ptyTabId?: string
  ptyStarted?: boolean
  vaultSessionId?: string
  vaultStructuredSessionId?: string
  vaultAgent?: AiVaultAgent
  vaultFilePath?: string
  vaultExecutionHostId?: ExecutionHostId
  resumeCommand?: string
  updatedAt: number
  archived?: boolean
}

export type PersistedShellState = {
  shellEnabled: boolean
  sidebarCollapsed: boolean
  sidebarWidth?: number
  activeAgentId: string
  customAgents: CocoAgentEntry[]
  recentSessions: CocoRecentSession[]
  hiddenVaultKeys?: string[]
  showExternalVaultHistory?: boolean
  activeSessionId: string | null
  messagesBySession: Record<string, CocoChatMessage[]>
  selectedModelByAgent: Record<string, string>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  crossReviewGuardMode?: CrossModelReviewGuardMode
}

export const COCO_TEAM_COMMANDER_FALLBACK_ID = '__commander__'

export type CocoCodexShellState = {
  shellEnabled: boolean
  activeSection: CocoShellSection
  activeCustomizeTab: CocoCustomizeTabId
  activeSettingsTab: CocoSettingsTabId
  activeTeamArea: CocoTeamArea
  activePipelineId: string | null
  botPipelines: BotPipelineDefinition[]
  newBotTeamModalOpen: boolean
  selectedTeamMemberId: string | null
  sidebarCollapsed: boolean
  sidebarWidth: number
  activeAgentId: string
  customAgents: CocoAgentEntry[]
  recentSessions: CocoRecentSession[]
  hiddenVaultKeys: string[]
  showExternalVaultHistory: boolean
  activeSessionId: string | null
  activeDrawer: CocoDrawerKind
  customAgentModalOpen: boolean
  selectedModelByAgent: Record<string, string>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  crossReviewGuardMode: CrossModelReviewGuardMode
  pendingComposerDraft: { id: number; text: string; key: string } | null
  messagesBySession: Record<string, CocoChatMessage[]>
  vaultSessions: AiVaultSession[]
  attachedFiles: CocoAttachedFile[]
  setVaultSessions: (sessions: AiVaultSession[]) => void
  addAttachedFile: (file: CocoAttachedFile) => void
  removeAttachedFile: (filePath: string) => void
  clearAttachedFiles: () => void
  setShellEnabled: (enabled: boolean) => void
  setActiveSection: (section: CocoShellSection) => void
  setActiveCustomizeTab: (tab: CocoCustomizeTabId) => void
  setActiveSettingsTab: (tab: CocoSettingsTabId) => void
  setActiveTeamArea: (area: CocoTeamArea) => void
  setActivePipelineId: (id: string | null) => void
  setBotPipelines: (pipelines: BotPipelineDefinition[]) => void
  setNewBotTeamModalOpen: (open: boolean) => void
  setSelectedTeamMemberId: (memberId: string | null) => void
  toggleSidebarCollapsed: () => void
  setSidebarWidth: (width: number) => void
  setActiveAgentId: (agentId: string) => void
  setAgentModel: (agentId: string, modelId: string) => void
  setThinkingLevel: (level: CocoThinkingLevel) => void
  togglePermissionMode: () => void
  setCrossReviewGuardMode: (mode: CrossModelReviewGuardMode) => void
  setPendingComposerDraft: (text: string, key: string) => void
  consumePendingComposerDraft: (id: number) => void
  recordUserMessage: (
    content: string,
    context?: { worktreeId?: string; branch?: string }
  ) => CocoRecentSession | null
  addCustomAgent: (input: {
    name: string
    kind: CocoAgentKind
    badgeText?: string
    commandOrUrl?: string
  }) => CocoAgentEntry
  removeCustomAgent: (agentId: string) => void
  createSession: (input?: {
    title?: string
    worktreeId?: string
    branch?: string
  }) => CocoRecentSession
  openVaultSession: (session: AiVaultSession, mappedAgentId: string) => void
  archiveVaultSession: (session: AiVaultSession, mappedAgentId: string, label: string) => void
  hideVaultSessions: (keys: readonly string[]) => void
  setShowExternalVaultHistory: (show: boolean) => void
  toggleExternalVaultHistory: () => void
  selectSession: (sessionId: string) => void
  renameSession: (sessionId: string, title: string) => void
  archiveSession: (sessionId: string) => void
  restoreSession: (sessionId: string) => void
  deleteSession: (sessionId: string) => void
  removeVaultSessionById: (vaultId: string) => void
  bindSessionNativeTab: (sessionId: string, nativeTabId: string) => void
  bindSessionPtyTab: (sessionId: string, ptyTabId: string) => void
  markSessionPtyStarted: (sessionId: string) => void
  setActiveDrawer: (drawer: CocoDrawerKind) => void
  toggleDrawer: (drawer: Exclude<CocoDrawerKind, null>) => void
  setCustomAgentModalOpen: (open: boolean) => void
}

export const BUILTIN_COCO_AGENTS: CocoAgentEntry[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    kind: 'cli',
    iconKind: 'claude',
    commandOrUrl: 'claude',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  },
  {
    id: 'codex',
    name: 'Codex',
    kind: 'cli',
    iconKind: 'codex',
    commandOrUrl: 'codex',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    kind: 'cli',
    iconKind: 'antigravity',
    commandOrUrl: 'agy -p',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  },
  {
    id: 'gemini',
    name: 'Gemini',
    kind: 'cli',
    iconKind: 'gemini',
    commandOrUrl: 'gemini',
    builtIn: true,
    defaultModel: DEFAULT_MODEL_SENTINEL
  }
]

export function collectDetectedCocoAgents(
  detectedAgentIds?: readonly string[] | null,
  detectedByContext?: Readonly<Record<string, readonly string[] | null>> | null
): Record<string, boolean> {
  const map: Record<string, boolean> = {}
  for (const id of detectedAgentIds ?? []) {
    map[id] = true
  }
  if (detectedByContext) {
    for (const ids of Object.values(detectedByContext)) {
      for (const id of ids ?? []) {
        map[id] = true
      }
    }
  }
  return map
}

export function getAllCocoAgents(
  customAgents: readonly CocoAgentEntry[],
  detectedAgents?: Readonly<Record<string, boolean>> | null,
  disabledTuiAgents?: readonly string[] | null
): CocoAgentEntry[] {
  const result: CocoAgentEntry[] = [...BUILTIN_COCO_AGENTS]
  const seen = new Set<string>(result.map((agent) => agent.id))

  if (detectedAgents) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
    const platform: NodeJS.Platform = /mac/i.test(ua)
      ? 'darwin'
      : /linux/i.test(ua)
        ? 'linux'
        : 'win32'
    for (const [id, cfg] of Object.entries(TUI_AGENT_CONFIG)) {
      if (
        !isTuiAgent(id) ||
        seen.has(id) ||
        detectedAgents[id] !== true ||
        !isTuiAgentEnabled(id, disabledTuiAgents)
      ) {
        continue
      }
      const displayName = tuiAgentDisplayName(id) ?? id
      seen.add(id)
      result.push({
        id,
        name: displayName,
        kind: 'cli',
        iconKind: 'custom',
        commandOrUrl: getTuiAgentLaunchCommand(cfg, platform),
        description: `${displayName} CLI`,
        builtIn: true,
        defaultModel: DEFAULT_MODEL_SENTINEL
      })
    }
  }

  for (const agent of customAgents) {
    if (!seen.has(agent.id)) {
      seen.add(agent.id)
      result.push(agent)
    }
  }
  return result
}

export {
  buildSafeCliCommand,
  normalizeCustomBadge,
  persistShellSnapshot,
  readPersistedState,
  sanitizePersistedCustomAgents,
  sanitizePersistedHiddenVaultKeys,
  writePersistedState
} from './coco-codex-shell-persistence'
