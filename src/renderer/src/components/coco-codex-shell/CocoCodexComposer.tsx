import { useCocoChatSend } from './use-coco-chat-send'
import type React from 'react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { GEMINI_DESKTOP_BRIDGE_MAX_CHARS } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { useAppStore } from '@/store/index'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useSessionDraft } from './coco-composer-session'
import { useCocoVisibleAgents } from './coco-agent-capability-routing'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { buildComposerContextChip } from './coco-codex-context-helper'
import { resolveAttachedFileEntry } from './coco-native-chat-launcher'
import { useCocoComposerModelOptions } from './use-coco-composer-fast-mode'
import { CocoComposerAttachments } from './CocoComposerTray'
import { CocoCodexComposerFooter } from './CocoCodexComposerFooter'
import { useCocoQuotaActions, type CocoQuotaPopoverTab } from './CocoQuotaPopoverContent'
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
import { isGeminiDesktopAgentId } from './coco-agent-catalog'
import {
  CocoComposerGeminiHeaderBar,
  resolveCocoComposerGeminiViewState,
  type CocoCodexComposerProps
} from './coco-composer-gemini-view'
import { CocoGeminiTextContextChips } from './CocoGeminiDesktopComposerControls'
import {
  GEMINI_TEXT_CONTEXT_ACCEPT,
  addFilesToGeminiTextContext,
  formatGeminiDesktopPromptWithContext,
  useGeminiDesktopTextAttachments,
  useGeminiDesktopTextAttachmentsStore
} from './coco-gemini-text-context'

type DropdownKind = ComposerDropdownKind

export function CocoCodexComposer(props: CocoCodexComposerProps): React.JSX.Element {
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
  const geminiTextFileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const geminiTextAttachments = useGeminiDesktopTextAttachments(draftKey)
  const removeGeminiTextAttachment = useGeminiDesktopTextAttachmentsStore((s) => s.removeAttachment)
  useCocoPendingDraftSync(draftKey, draft, setDraft)
  const matchedSlashSkills = useMemo(
    () => filterSlashSkills(installedSkills, draft, slashDismissed),
    [installedSkills, draft, slashDismissed]
  )

  const allAgents = useCocoVisibleAgents()
  const modelOpts = useCocoComposerModelOptions({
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
  const isGeminiDesktopAgent =
    isGeminiDesktopAgentId(currentAgent.id) || currentAgent.kind === 'desktop'
  const bridgeCooldownSec = props.geminiDesktopCooldownSec ?? 0
  const {
    isGeminiDesktopBridge,
    isPlainTextOnlyChannel,
    textareaDisabled: bridgeTextareaDisabled,
    sendDisabled: bridgeSendDisabled,
    sendTitle: bridgeSendTitle,
    placeholder: textareaPlaceholder
  } = resolveCocoComposerGeminiViewState({
    isGeminiAgent: gemini.isGeminiAgent,
    isGeminiDesktopAgent,
    geminiChannel: gemini.geminiChannel,
    isApiAgent,
    status: props.geminiDesktopStatus,
    streaming: props.geminiDesktopStreaming,
    cooldownSec: bridgeCooldownSec
  })
  const bridgeComposed = useMemo(
    () =>
      isGeminiDesktopBridge
        ? formatGeminiDesktopPromptWithContext(draft, geminiTextAttachments)
        : null,
    [draft, geminiTextAttachments, isGeminiDesktopBridge]
  )
  const deepResearchEnabled = Boolean(
    props.geminiDesktopControls?.deepResearchEnabled ??
    props.geminiDesktopStatus?.lastHealth?.deepResearchEnabled ??
    false
  )
  const handleGeminiTextFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ): Promise<void> => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    await addFilesToGeminiTextContext({
      files,
      draftKey,
      draft,
      onInfo: (message) => toast.info(message),
      onWarn: (message) => toast.warning(message)
    })
  }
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
        <CocoComposerGeminiHeaderBar
          isGeminiAgent={gemini.isGeminiAgent}
          isGeminiDesktopBridge={isGeminiDesktopBridge}
          geminiChannel={gemini.geminiChannel}
          geminiErrorText={gemini.geminiErrorText}
          hasGeminiApiToken={Boolean(gemini.activeGeminiApiToken)}
          consentAccepted={gemini.geminiDesktopBridgeConsent.accepted}
          status={props.geminiDesktopStatus}
          checkingHealth={props.geminiDesktopCheckingHealth}
          streaming={props.geminiDesktopStreaming}
          cooldownSec={bridgeCooldownSec}
          elapsedSec={props.geminiDesktopElapsedSec}
          unknownSend={props.geminiDesktopUnknownSend}
          interactiveCards={props.geminiDesktopInteractiveCards}
          onClickCardAction={props.onClickGeminiDesktopCardAction}
          onOpenOfficialApp={props.onOpenOfficialGeminiDesktop}
          onSwitchToApi={gemini.handleSwitchGeminiToApi}
          onSwitchToAntigravity={gemini.handleSwitchGeminiToAntigravity}
          onOpenRiskModal={props.onOpenGeminiDesktopRiskModal}
          onOpenHealthModal={props.onOpenGeminiDesktopHealthModal}
          onRecheckHealth={props.onRecheckGeminiDesktopHealth}
          onRevokeConsent={props.onRevokeGeminiDesktopConsent}
          onStopStream={props.onStopApiStream}
        />
        <div className="coco-v2-composer-card">
          {isGeminiDesktopBridge ? (
            <CocoGeminiTextContextChips
              attachments={geminiTextAttachments}
              onRemove={(id) => removeGeminiTextAttachment(draftKey, id)}
            />
          ) : !isPlainTextOnlyChannel ? (
            <CocoComposerAttachments attachedFiles={attachedFiles} onRemove={removeAttachedFile} />
          ) : null}

          {!isPlainTextOnlyChannel ? (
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
            disabled={bridgeTextareaDisabled}
            placeholder={textareaPlaceholder}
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
                !isPlainTextOnlyChannel &&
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
                if (
                  !bridgeSendDisabled &&
                  (!isGeminiDesktopBridge ||
                    (bridgeComposed?.totalChars ?? draft.length) <= GEMINI_DESKTOP_BRIDGE_MAX_CHARS)
                ) {
                  handleSend()
                }
              }
            }}
          />

          {isGeminiDesktopBridge ? (
            <input
              ref={geminiTextFileInputRef}
              type="file"
              accept={GEMINI_TEXT_CONTEXT_ACCEPT}
              multiple
              hidden
              onChange={(e) => void handleGeminiTextFileChange(e)}
            />
          ) : !isPlainTextOnlyChannel ? (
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

          <CocoCodexComposerFooter
            composerProps={props}
            modelOpts={modelOpts}
            isGeminiDesktopBridge={isGeminiDesktopBridge}
            isApiAgent={isApiAgent}
            deepResearchEnabled={deepResearchEnabled}
            bridgeTextareaDisabled={bridgeTextareaDisabled}
            bridgeSendDisabled={bridgeSendDisabled}
            bridgeSendTitle={bridgeSendTitle}
            bridgeTotalChars={bridgeComposed?.totalChars}
            hasGeminiTextAttachments={geminiTextAttachments.length > 0}
            geminiDesktopConsentAccepted={gemini.geminiDesktopBridgeConsent.accepted}
            openMenu={openMenu}
            draft={draft}
            onPickGeminiTextFiles={() => geminiTextFileInputRef.current?.click()}
            onPickLocalFiles={() => fileInputRef.current?.click()}
            onOpenPopover={openPopoverAt}
            onSend={handleSend}
            contextChip={contextChip}
            limitLabel={quotaSnapshot.shortBarText}
            activeQuotaTab={openMenu === 'quota' ? quotaTab : null}
          />
        </div>
      </div>

      <CocoComposerMenus
        openMenu={openMenu}
        menuPos={menuPos}
        menuRef={menuRef}
        allWorktrees={allWorktrees}
        allAgents={allAgents}
        currentAgent={currentAgent}
        currentModelId={modelOpts.currentModelId}
        modelOptions={modelOpts.discoveredModels}
        loadingModels={modelOpts.loadingModels}
        isApiMode={isApiAgent}
        isStructuredAgent={modelOpts.isStructuredAgent}
        catalogUnavailable={modelOpts.catalogUnavailable}
        onRefreshModels={modelOpts.refreshModels}
        onOpenOrchestratorSettings={
          currentAgent.id === 'antigravity' ? () => setOrchestratorSettingsOpen(true) : undefined
        }
        effortOptions={modelOpts.supportedEffortOptions}
        effectiveEffort={modelOpts.effectiveEffort}
        effortSettable={modelOpts.effortSettable}
        effortDisabledReason={modelOpts.effortDisabledReason}
        fastModeSupported={modelOpts.fastModeSupported}
        fastModeSettable={modelOpts.fastModeSettable}
        fastModeDisabledReason={modelOpts.fastModeDisabledReason}
        fastModeEnabled={modelOpts.fastModeEnabled}
        onToggleFastMode={modelOpts.handleToggleFastMode}
        onClose={() => setOpenMenu(null)}
        onSelectWorktree={setActiveWorktree}
        onOpenAddRepo={() => openModal('add-repo')}
        onOpenCreateWorktree={() => openModal('create-worktree')}
        onSelectAgent={setActiveAgentId}
        onSelectModel={modelOpts.handleSelectModel}
        onSelectThinking={modelOpts.handleSelectThinking}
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
