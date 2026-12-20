import type {
  AiVaultAgent,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { GeminiDesktopSessionAnchor } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { CustomApiTokenProvider } from '../../../../shared/api-tokens/custom-api-tokens'
import type { BotPipelineDefinition } from '../../../../shared/pipelines/pipeline-types'
import type { CrossModelReviewGuardMode } from '../../../../shared/pipelines/cross-model-review-types'
import type { CocoSettingsTabId } from './coco-settings-helper'
import type { CocoThinkingLevel } from './coco-thinking-effort'
import type { CocoGeminiChannel, CocoGeminiDesktopBridgeConsent } from './coco-gemini-channels'
export * from './coco-thinking-effort'
export {
  BUILTIN_COCO_AGENTS,
  DEFAULT_MODEL_SENTINEL,
  GEMINI_DESKTOP_AGENT_ID,
  isGeminiDesktopAgentId
} from './coco-agent-catalog'

export const DEFAULT_SIDEBAR_WIDTH = 224
export const MIN_SIDEBAR_WIDTH = 180
export const MAX_SIDEBAR_WIDTH = 460

export function clampCocoSidebarWidth(width: number, viewportWidth?: number): number {
  const safe = Number.isFinite(width) ? width : DEFAULT_SIDEBAR_WIDTH
  const viewportMax =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.max(MIN_SIDEBAR_WIDTH, Math.floor(viewportWidth * 0.45))
      : MAX_SIDEBAR_WIDTH
  return Math.round(Math.max(MIN_SIDEBAR_WIDTH, Math.min(viewportMax, MAX_SIDEBAR_WIDTH, safe)))
}

export type CocoShellSection = 'chat' | 'team' | 'tasks' | 'automations' | 'customize' | 'settings'
export type CocoTeamArea = 'group' | 'pipeline'
export type CocoCustomizeTabId = 'skills' | 'plugins'
export type CocoAgentKind = 'cli' | 'web' | 'api' | 'desktop'
export type CocoAgentIconKind = 'claude' | 'codex' | 'antigravity' | 'gemini' | 'custom'
export type CocoDrawerKind = 'diff' | 'terminal' | 'preview' | 'native-chat' | 'review' | null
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
  reasoning?: string
  error?: string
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
  apiTokenId?: string
  apiProvider?: CustomApiTokenProvider
  apiModels?: string[]
}

export type CocoCustomAgentEntry = CocoAgentEntry & { kind: 'cli' | 'web' }

export type CocoRecentSession = {
  id: string
  title: string
  agentId: string
  modelId?: string
  /** 绑定首次发送时的 `${provider}|${origin}` 指纹，防止令牌换服务后旧历史跨主机发送。 */
  apiEndpointFingerprint?: string
  /** Gemini 原生会话归属通道（三通道严格隔离，缺省老记录保持只读）。 */
  geminiChannel?: CocoGeminiChannel
  /** Gemini 会话关联通道账号/令牌引用（如 api:<tokenId> 或 cli:local）。 */
  geminiAccountRef?: string
  /** Gemini 桌面端桥接双锚点指纹（进程实例 + 末条对话摘要），用于发送前防串台复核。 */
  geminiDesktopAnchor?: GeminiDesktopSessionAnchor
  /** 检测到桌面 2 切聊天/重启/换号时的只读冻结原因。 */
  geminiDesktopFrozenReason?: string
  /** 上次桌面端桥接发送处于结果未知态（照计配额，严禁自动重发）。 */
  geminiDesktopUnknownSend?: boolean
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
  addedBuiltinAgentIds?: string[]
  removedBuiltinAgentIds?: string[]
  addedApiTokenIds?: string[]
  onboardingAgentDetectDone?: boolean
  pendingLegacyDetectedSync?: boolean
  customAgents: CocoCustomAgentEntry[]
  recentSessions: CocoRecentSession[]
  hiddenVaultKeys?: string[]
  showExternalVaultHistory?: boolean
  activeSessionId: string | null
  messagesBySession: Record<string, CocoChatMessage[]>
  selectedModelByAgent: Record<string, string>
  fastModeByAgent?: Record<string, boolean>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  crossReviewGuardMode?: CrossModelReviewGuardMode
  geminiChannel?: CocoGeminiChannel
  geminiDesktopBridgeConsent?: CocoGeminiDesktopBridgeConsent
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
  addedBuiltinAgentIds: string[]
  removedBuiltinAgentIds: string[]
  discoveredBuiltinAgentIds: string[]
  addedApiTokenIds: string[]
  onboardingAgentDetectDone: boolean
  onboardingDetectModalOpen: boolean
  pendingLegacyDetectedSync: boolean
  customAgents: CocoCustomAgentEntry[]
  recentSessions: CocoRecentSession[]
  hiddenVaultKeys: string[]
  showExternalVaultHistory: boolean
  activeSessionId: string | null
  activeDrawer: CocoDrawerKind
  customAgentModalOpen: boolean
  customAgentModalInitialTab: 'builtin' | 'api'
  selectedModelByAgent: Record<string, string>
  fastModeByAgent: Record<string, boolean>
  thinkingLevel: CocoThinkingLevel
  permissionMode: CocoPermissionMode
  crossReviewGuardMode: CrossModelReviewGuardMode
  geminiChannel: CocoGeminiChannel
  geminiDesktopBridgeConsent: CocoGeminiDesktopBridgeConsent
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
  setSessionModel: (
    sessionId: string,
    modelId: string,
    opts?: { syncAgentDefault?: boolean }
  ) => void
  setAgentFastMode: (agentId: string, enabled: boolean) => void
  setThinkingLevel: (level: CocoThinkingLevel) => void
  togglePermissionMode: () => void
  setCrossReviewGuardMode: (mode: CrossModelReviewGuardMode) => void
  setGeminiChannel: (channel: CocoGeminiChannel) => void
  setGeminiDesktopBridgeConsent: (consent: CocoGeminiDesktopBridgeConsent) => void
  setPendingComposerDraft: (text: string, key: string) => void
  consumePendingComposerDraft: (id: number) => void
  recordUserMessage: (
    content: string,
    context?: {
      worktreeId?: string
      branch?: string
      sessionId?: string
      agentId?: string
      geminiChannel?: CocoGeminiChannel
      strictSessionTarget?: boolean
      expectExistingSession?: boolean
      activateOnCreate?: boolean
    }
  ) => CocoRecentSession | null
  appendAssistantMessage: (
    sessionId: string,
    msg: {
      id?: string
      content: string
      reasoning?: string
      error?: string
      agentId: string
      model: string
      createdAt?: number
    }
  ) => void
  addBuiltinAgents: (agentIds: readonly string[], options?: { activateFirst?: boolean }) => string[]
  addApiTokenAgent: (
    tokenId: string,
    options?: { defaultModel?: string; activate?: boolean }
  ) => string
  addCustomAgent: (input: {
    name: string
    kind: 'cli' | 'web'
    badgeText?: string
    commandOrUrl?: string
  }) => CocoCustomAgentEntry
  removeAgent: (agentId: string, visibleOrderIds?: readonly string[]) => string
  removeCustomAgent: (agentId: string) => void
  completeOnboardingDetect: () => void
  setOnboardingDetectModalOpen: (open: boolean) => void
  syncLegacyDetectedAgents: (
    detectedIds: readonly string[],
    disabledTuiAgents?: readonly string[] | null
  ) => void
  reconcileAutoDetectedAgents: (
    detectedIds: readonly string[],
    disabledTuiAgents?: readonly string[] | null,
    platform?: NodeJS.Platform
  ) => string[]
  dismissDiscoveredBuiltinAgents: (agentIds: readonly string[]) => void
  createSession: (input?: {
    id?: string
    title?: string
    worktreeId?: string
    branch?: string
    modelId?: string
    agentId?: string
    geminiChannel?: CocoGeminiChannel
    activate?: boolean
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
  bindSessionApiFingerprint: (sessionId: string, fingerprint: string) => void
  bindSessionGeminiDesktopAnchor: (sessionId: string, anchor: GeminiDesktopSessionAnchor) => void
  freezeSessionGeminiDesktop: (sessionId: string, reason: string) => void
  markSessionGeminiDesktopUnknownSend: (sessionId: string, unknown: boolean) => void
  markSessionPtyStarted: (sessionId: string) => void
  setActiveDrawer: (drawer: CocoDrawerKind) => void
  toggleDrawer: (drawer: Exclude<CocoDrawerKind, null>) => void
  setCustomAgentModalOpen: (open: boolean) => void
  openAddAgentModal: (tab?: 'builtin' | 'api') => void
}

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

export {
  buildSafeCliCommand,
  normalizeCustomBadge,
  persistShellSnapshot,
  readPersistedState,
  sanitizePersistedCustomAgents,
  sanitizePersistedFastModeByAgent,
  sanitizePersistedHiddenVaultKeys,
  writePersistedState
} from './coco-codex-shell-persistence'
