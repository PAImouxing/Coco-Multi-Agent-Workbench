import { useCocoChatSend } from './use-coco-chat-send'
import type React from 'react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Plus, ShieldCheck, Zap } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useSessionDraft } from './coco-composer-session'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import { useCocoVisibleAgents } from './coco-agent-capability-routing'
import {
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { buildComposerContextChip } from './coco-codex-context-helper'
import { resolveAttachedFileEntry } from './coco-native-chat-launcher'
import { useCocoComposerModelOptions } from './use-coco-composer-fast-mode'
import { CocoComposerAttachments, CocoComposerRightControls } from './CocoComposerTray'
import {
  CocoComposerMetricsStrip,
  useCocoQuotaActions,
  type CocoQuotaPopoverTab
} from './CocoQuotaPopoverContent'
import { useCocoContextDiagnostics } from './use-coco-context-diagnostics'
import {
  CocoComposerMenus,
  useComposerMenuDismiss,
  type ComposerDropdownKind
} from './CocoComposerMenus'
import {
  CocoSlashSkillMenu,
  filterSlashSkills,
  handleSlashMenuKeyDown,
  useInstalledSlashSkills
} from './CocoSlashSkillMenu'
import { AntigravityOrchestratorSettingsModal } from '@/components/native-chat/session/options/controls/AntigravityOrchestratorSettingsModal'
import {
  useCocoComposerAllWorktrees,
  useCocoComposerGeminiState,
  useCocoPendingDraftSync
} from './use-coco-composer-gemini'
import { CocoGeminiChannelSwitcher, CocoGeminiSlowAndErrorBar } from './CocoGeminiChannelControls'

type DropdownKind = ComposerDropdownKind

export function CocoCodexComposer(props: {
  currentAgent: CocoAgentEntry
  projectName: string
  branchName: string
  worktreeId?: string
  embeddedBridge?: NativeChatEmbeddedBridge | null
  isApiStreaming?: boolean
  geminiErrorText?: string | null
  onOpenGeminiDesktopRiskModal?: () => void
  onStopApiStream?: () => void
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onOpenPreview: () => void
  onUserMessageSent: (sessionKey: string, baselineId: string, prompt: string) => void
  workDir: string
  onExecuteAgentPrompt: (
    agent: CocoAgentEntry,
    prompt: string,
    session: CocoRecentSession | null
  ) => void
}): React.JSX.Element {
  const { currentAgent, worktreeId, embeddedBridge = null } = props
  const { onOpenTerminal, onOpenDiff, onOpenPreview } = props
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const [orchestratorSettingsOpen, setOrchestratorSettingsOpen] = useState(false)

  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const openModal = useAppStore((s) => s.openModal)
  const rateLimits = useAppStore((s) => s.rateLimits)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)

  const sessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const activeSession = useMemo(
    () => recentSessions.find((item) => item.id === sessionId) ?? null,
    [recentSessions, sessionId]
  )
  const gemini = useCocoComposerGeminiState({
    currentAgent,
    activeSession,
    worktreeId,
    sessionId,
    embeddedBridge,
    geminiErrorText: props.geminiErrorText
  })
  const { draftKey } = gemini
  const { draft, setDraft, attachedFiles, addAttachedFile, removeAttachedFile } =
    useSessionDraft(draftKey)
  const [openMenu, setOpenMenu] = useState<DropdownKind>(null)
  const [quotaTab, setQuotaTab] = useState<CocoQuotaPopoverTab>('quota')
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number }>({ left: 0, bottom: 0 })
  const installedSkills = useInstalledSlashSkills()
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  useCocoPendingDraftSync(draftKey, draft, setDraft)
  const matchedSlashSkills = useMemo(
    () => filterSlashSkills(installedSkills, draft, slashDismissed),
    [installedSkills, draft, slashDismissed]
  )

  const allAgents = useCocoVisibleAgents()
  const {
    discoveredModels,
    loadingModels,
    isStructuredAgent,
    catalogUnavailable,
    currentModelId,
    currentModelLabel,
    supportsEffort,
    effortSettable,
    effortDisabledReason,
    supportedEffortOptions,
    effectiveEffort,
    effectiveThinkingLabel,
    permissionMode,
    fastModeSupported,
    fastModeSettable,
    fastModeDisabledReason,
    fastModeEnabled,
    refreshModels,
    handleTogglePermissionMode,
    handleSelectModel,
    handleSelectThinking,
    handleToggleFastMode
  } = useCocoComposerModelOptions({
    currentAgent,
    activeSession,
    worktreeId,
    openMenu,
    embeddedBridge
  })

  const allWorktrees = useCocoComposerAllWorktrees()

  const quotaSnapshot = useMemo(
    () => resolveCocoAgentQuota(currentAgent, rateLimits),
    [currentAgent, rateLimits]
  )

  const contextDiagnostics = useCocoContextDiagnostics({
    agentId: currentAgent.id,
    popoverOpen: openMenu === 'quota',
    liveContextUsage: embeddedBridge?.contextUsage ?? null,
    canCompact: Boolean(embeddedBridge?.canCompact),
    onCompact: embeddedBridge?.compact
  })

  const contextChip = useMemo(
    () =>
      buildComposerContextChip({
        overview: contextDiagnostics.overview,
        diagnostics: contextDiagnostics.snapshot
      }),
    [contextDiagnostics.overview, contextDiagnostics.snapshot]
  )

  const closeMenu = useCallback(() => setOpenMenu(null), [])
  useComposerMenuDismiss(openMenu, menuRef, closeMenu)

  const {
    refreshing: refreshingQuota,
    refreshQuota,
    openAgentSettings
  } = useCocoQuotaActions(currentAgent.id)

  const openPopoverAt = (
    kind: Exclude<DropdownKind, null>,
    target: HTMLElement,
    nextQuotaTab?: CocoQuotaPopoverTab
  ): void => {
    if (openMenu === kind && (!nextQuotaTab || quotaTab === nextQuotaTab)) {
      setOpenMenu(null)
      return
    }
    const rect = target.getBoundingClientRect()
    const reserveWidth = kind === 'quota' ? 356 : 240
    setMenuPos({
      left: Math.max(16, Math.min(rect.left, window.innerWidth - reserveWidth)),
      bottom: window.innerHeight - rect.top + 8
    })
    if (nextQuotaTab) {
      setQuotaTab(nextQuotaTab)
    }
    setOpenMenu(kind)
    if (kind === 'quota' && (nextQuotaTab ?? quotaTab) === 'quota' && quotaSnapshot.canRefresh) {
      void fetchRateLimits()
    }
  }

  const handleSend = useCocoChatSend(props, currentAgent, draftKey)
  const { isApiAgent } = gemini
  if (currentAgent.kind === 'web') {
    return (
      <div className="coco-v2-msg-actions">
        <span>仅限人工访问，不转发文字或附件</span>
        <button className="coco-v2-btn-primary" type="button" onClick={onOpenPreview}>
          在内置浏览器打开
        </button>
      </div>
    )
  }

  return (
    <div className="coco-v2-composer-dock">
      <div className="coco-v2-composer-wrap">
        {gemini.isGeminiAgent ? (
          <CocoGeminiSlowAndErrorBar
            channel={gemini.geminiChannel}
            isWorking={gemini.geminiChannel === 'cli' && Boolean(embeddedBridge?.isWorking)}
            errorText={gemini.geminiCliErrorText}
            hasGeminiApiToken={Boolean(gemini.activeGeminiApiToken)}
            onSwitchToApi={gemini.handleSwitchGeminiToApi}
            onSwitchToAntigravity={gemini.handleSwitchGeminiToAntigravity}
            onOpenDesktopRiskModal={() => props.onOpenGeminiDesktopRiskModal?.()}
          />
        ) : null}
        <div className="coco-v2-composer-card">
          {!isApiAgent ? (
            <CocoComposerAttachments attachedFiles={attachedFiles} onRemove={removeAttachedFile} />
          ) : null}

          {!isApiAgent ? (
            <CocoSlashSkillMenu
              skills={matchedSlashSkills}
              activeIndex={slashIndex}
              onHoverIndex={setSlashIndex}
              onPickSkill={(skill) => {
                setDraft(`/${skill.name} `)
                setSlashDismissed(false)
                setSlashIndex(0)
              }}
            />
          ) : null}

          <textarea
            ref={textareaRef}
            className="coco-v2-composer-textarea"
            rows={2}
            placeholder={
              isApiAgent
                ? '输入消息，Enter 发送，Shift + Enter 换行'
                : '随心输入，输入 / 唤出本机技能，Enter 发送，Shift + Enter 换行'
            }
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setSlashDismissed(false)
              setSlashIndex(0)
            }}
            onKeyDown={(e) => {
              if (isImeOwnedKeyboardEvent(e)) {
                return
              }
              if (
                !isApiAgent &&
                handleSlashMenuKeyDown({
                  event: e,
                  skills: matchedSlashSkills,
                  activeIndex: slashIndex,
                  setActiveIndex: setSlashIndex,
                  onPickSkill: (skill) => {
                    setDraft(`/${skill.name} `)
                    setSlashIndex(0)
                  },
                  onDismiss: () => setSlashDismissed(true)
                })
              ) {
                return
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
          />

          {!isApiAgent ? (
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                for (const file of files) {
                  addAttachedFile(resolveAttachedFileEntry(file, window.api.fs?.getPathForFile))
                }
                e.target.value = ''
              }}
            />
          ) : null}

          <div className="coco-v2-composer-footer">
            <div className="coco-v2-composer-left">
              {gemini.isGeminiAgent ? (
                <CocoGeminiChannelSwitcher
                  channel={gemini.geminiChannel}
                  consentAccepted={gemini.geminiDesktopBridgeConsent.accepted}
                  onSelectChannel={gemini.setGeminiChannel}
                  onRequestDesktopRiskModal={() => props.onOpenGeminiDesktopRiskModal?.()}
                />
              ) : null}
              {!isApiAgent ? (
                <>
                  <button
                    type="button"
                    className="coco-v2-icon-btn"
                    title="附加本地文件真实路径"
                    aria-label="附加文件"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Plus size={15} />
                  </button>

                  <button
                    type="button"
                    className="coco-v2-select-trigger"
                    onClick={handleTogglePermissionMode}
                    title="点击切换执行审批模式（确认后执行 / 自动执行）"
                  >
                    {permissionMode === 'approve' ? <ShieldCheck size={13} /> : <Zap size={13} />}
                    <span>{permissionMode === 'approve' ? '帮我批准' : '自动执行'}</span>
                  </button>
                </>
              ) : null}
            </div>

            <CocoComposerRightControls
              isWebAgent={false}
              openMenu={openMenu}
              currentModelLabel={currentModelLabel}
              supportsEffort={supportsEffort}
              thinkingLabel={effectiveThinkingLabel}
              effortSettable={effortSettable}
              effortDisabledReason={effortDisabledReason}
              fastModeSupported={fastModeSupported}
              fastModeSettable={fastModeSettable}
              fastModeDisabledReason={fastModeDisabledReason}
              fastModeActive={fastModeEnabled}
              onToggleFastMode={handleToggleFastMode}
              draft={draft}
              embeddedBridge={embeddedBridge}
              isApiStreaming={props.isApiStreaming}
              onStopApiStream={props.onStopApiStream}
              onOpenPopover={(kind, target) => openPopoverAt(kind, target)}
              onSend={handleSend}
            />
          </div>

          <div className="coco-orca-composer-telemetry-row">
            <CocoComposerMetricsStrip
              contextChip={contextChip}
              limitLabel={quotaSnapshot.shortBarText}
              activeOpenTab={openMenu === 'quota' ? quotaTab : null}
              onToggleTab={(tab, target) => openPopoverAt('quota', target, tab)}
            />
          </div>
        </div>
      </div>

      <CocoComposerMenus
        openMenu={openMenu}
        menuPos={menuPos}
        menuRef={menuRef}
        allWorktrees={allWorktrees}
        allAgents={allAgents}
        currentAgent={currentAgent}
        currentModelId={currentModelId}
        modelOptions={discoveredModels}
        loadingModels={loadingModels}
        isApiMode={isApiAgent}
        isStructuredAgent={isStructuredAgent}
        catalogUnavailable={catalogUnavailable}
        onRefreshModels={refreshModels}
        onOpenOrchestratorSettings={
          currentAgent.id === 'antigravity' ? () => setOrchestratorSettingsOpen(true) : undefined
        }
        effortOptions={supportedEffortOptions}
        effectiveEffort={effectiveEffort}
        effortSettable={effortSettable}
        effortDisabledReason={effortDisabledReason}
        fastModeSupported={fastModeSupported}
        fastModeSettable={fastModeSettable}
        fastModeDisabledReason={fastModeDisabledReason}
        fastModeEnabled={fastModeEnabled}
        onToggleFastMode={handleToggleFastMode}
        onClose={() => setOpenMenu(null)}
        onSelectWorktree={setActiveWorktree}
        onOpenAddRepo={() => openModal('add-repo')}
        onOpenCreateWorktree={() => openModal('create-worktree')}
        onSelectAgent={setActiveAgentId}
        onSelectModel={handleSelectModel}
        onSelectThinking={handleSelectThinking}
        onOpenTerminal={onOpenTerminal}
        onOpenDiff={onOpenDiff}
        onOpenPreview={onOpenPreview}
        quotaSnapshot={quotaSnapshot}
        quotaTab={quotaTab}
        contextDiagnostics={contextDiagnostics}
        refreshingQuota={refreshingQuota}
        onRefreshQuota={() => void refreshQuota()}
        onOpenAgentSettings={openAgentSettings}
      />
      <AntigravityOrchestratorSettingsModal
        open={orchestratorSettingsOpen}
        onClose={() => setOrchestratorSettingsOpen(false)}
      />
    </div>
  )
}
