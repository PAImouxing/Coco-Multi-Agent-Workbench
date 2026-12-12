import React, { useCallback, useMemo, useRef, useState } from 'react'
import { Plus, ShieldCheck, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useTeamAgentModelCatalog } from '@/components/team-preset/useTeamAgentModelCatalog'
import { usePendingComposerDraft } from './coco-cross-review-helpers'
import type { NativeChatEmbeddedBridge } from '@/components/native-chat/native-chat-view-types'
import {
  DEFAULT_MODEL_SENTINEL,
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { buildComposerUsageMetrics, resolveCocoAgentQuota } from './coco-codex-quota-helper'
import { buildComposerContextChip } from './coco-codex-context-helper'
import {
  formatPromptWithAttachments,
  mapCocoPermissionToChatMode,
  mapThinkingLevelToEffort,
  resolveAttachedFileEntry,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import {
  CocoComposerAttachments,
  CocoComposerRightControls,
  CocoComposerTray
} from './CocoComposerTray'
import { dispatchEmbeddedPrompt } from './CocoEmbeddedNativeChat'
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

type DropdownKind = ComposerDropdownKind

export function CocoCodexComposer(props: {
  projectName: string
  branchName: string
  worktreeId?: string
  embeddedBridge?: NativeChatEmbeddedBridge | null
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onOpenPreview: () => void
  onUserMessageSent?: () => void
  onExecuteAgentPrompt: (
    agent: CocoAgentEntry,
    prompt: string,
    session: CocoRecentSession | null
  ) => void
}): React.JSX.Element {
  const { projectName, branchName, worktreeId, embeddedBridge = null } = props
  const { onOpenTerminal, onOpenDiff, onOpenPreview, onUserMessageSent, onExecuteAgentPrompt } =
    props
  const activeAgentId = useCocoCodexShellStore((s) => s.activeAgentId)
  const setActiveAgentId = useCocoCodexShellStore((s) => s.setActiveAgentId)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const selectedModelByAgent = useCocoCodexShellStore((s) => s.selectedModelByAgent)
  const setAgentModel = useCocoCodexShellStore((s) => s.setAgentModel)
  const thinkingLevel = useCocoCodexShellStore((s) => s.thinkingLevel)
  const setThinkingLevel = useCocoCodexShellStore((s) => s.setThinkingLevel)
  const permissionMode = useCocoCodexShellStore((s) => s.permissionMode)
  const togglePermissionMode = useCocoCodexShellStore((s) => s.togglePermissionMode)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const attachedFiles = useCocoCodexShellStore((s) => s.attachedFiles)
  const addAttachedFile = useCocoCodexShellStore((s) => s.addAttachedFile)
  const removeAttachedFile = useCocoCodexShellStore((s) => s.removeAttachedFile)
  const clearAttachedFiles = useCocoCodexShellStore((s) => s.clearAttachedFiles)
  const recordUserMessage = useCocoCodexShellStore((s) => s.recordUserMessage)

  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore((s) => s.worktreesByRepo)
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const openModal = useAppStore((s) => s.openModal)
  const rateLimits = useAppStore((s) => s.rateLimits)
  const claudeSummary = useAppStore((s) => s.claudeUsageSummary)
  const codexSummary = useAppStore((s) => s.codexUsageSummary)
  const fetchRateLimits = useAppStore((s) => s.fetchRateLimits)

  const [draft, setDraft] = useState('')
  const [openMenu, setOpenMenu] = useState<DropdownKind>(null)
  const [quotaTab, setQuotaTab] = useState<CocoQuotaPopoverTab>('quota')
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number }>({ left: 0, bottom: 0 })
  const installedSkills = useInstalledSlashSkills()
  const [slashIndex, setSlashIndex] = useState(0)
  const [slashDismissed, setSlashDismissed] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  usePendingComposerDraft(setDraft, textareaRef)
  const matchedSlashSkills = useMemo(
    () => filterSlashSkills(installedSkills, draft, slashDismissed),
    [installedSkills, draft, slashDismissed]
  )

  const allAgents = useMemo(() => getAllCocoAgents(customAgents), [customAgents])
  const currentAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? allAgents[0],
    [allAgents, activeAgentId]
  )
  const currentTuiAgent = useMemo(() => resolveTuiAgentForCocoEntry(currentAgent), [currentAgent])
  const catalogIds = useMemo(() => (currentTuiAgent ? [currentTuiAgent] : []), [currentTuiAgent])
  const modelCatalog = useTeamAgentModelCatalog(catalogIds, openMenu === 'model')
  const discoveredModels = useMemo(
    () => (currentTuiAgent ? (modelCatalog.discoveredByAgent[currentTuiAgent] ?? []) : []),
    [currentTuiAgent, modelCatalog.discoveredByAgent]
  )
  const loadingModels = currentTuiAgent ? modelCatalog.loadingAgents.has(currentTuiAgent) : false
  const currentModelId = selectedModelByAgent[currentAgent.id] || DEFAULT_MODEL_SENTINEL
  const currentModelLabel = useMemo(() => {
    if (currentAgent.kind === 'web') {
      return '内置浏览器'
    }
    if (currentModelId === DEFAULT_MODEL_SENTINEL) {
      return '默认模型'
    }
    const found = discoveredModels.find((item) => item.id === currentModelId)
    return found?.label ?? currentModelId
  }, [currentAgent.kind, currentModelId, discoveredModels])

  const allWorktrees = useMemo(
    () =>
      repos.flatMap((repo) =>
        (worktreesByRepo[repo.id] ?? []).map((wt) => ({
          id: wt.id,
          displayName: wt.displayName || repo.displayName,
          branch: wt.branch || 'main'
        }))
      ),
    [repos, worktreesByRepo]
  )

  const quotaSnapshot = useMemo(
    () => resolveCocoAgentQuota(currentAgent, rateLimits),
    [currentAgent, rateLimits]
  )

  // 仅呈现本机可核验的真实 Token 与真实额度，零前端编造估算
  const metrics = useMemo(
    () =>
      buildComposerUsageMetrics({
        agentId: currentAgent.id,
        vaultSessions,
        claudeSummary,
        codexSummary,
        shortBarText: quotaSnapshot.shortBarText
      }),
    [currentAgent.id, vaultSessions, claudeSummary, codexSummary, quotaSnapshot.shortBarText]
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

  const handleTogglePermissionMode = (): void => {
    const next = permissionMode === 'approve' ? 'auto' : 'approve'
    togglePermissionMode()
    if (embeddedBridge) {
      void embeddedBridge.setOption('permissionMode', mapCocoPermissionToChatMode(next))
    }
  }

  const handleSelectModel = (agentId: string, modelId: string): void => {
    setAgentModel(agentId, modelId)
    if (embeddedBridge && agentId === currentAgent.id && modelId !== DEFAULT_MODEL_SENTINEL) {
      void embeddedBridge.setOption('model', modelId)
    }
  }

  const handleSelectThinking = (level: typeof thinkingLevel): void => {
    setThinkingLevel(level)
    if (embeddedBridge) {
      void embeddedBridge.setOption('effort', mapThinkingLevelToEffort(level))
    }
  }

  const handleSend = (): void => {
    const clean = draft.trim()
    if (!clean) {
      return
    }
    onUserMessageSent?.()
    const fullPrompt = formatPromptWithAttachments(clean, attachedFiles)
    if (embeddedBridge) {
      dispatchEmbeddedPrompt({
        bridge: embeddedBridge,
        fullPrompt,
        rawDraft: clean,
        onClearComposer: () => {
          setDraft('')
          clearAttachedFiles()
        },
        onRestoreDraft: setDraft,
        onBlocked: (reason) => toast.info(reason),
        onAfterAccepted: () => void fetchRateLimits()
      })
      return
    }
    if (!worktreeId && allWorktrees.length === 0) {
      onExecuteAgentPrompt(currentAgent, fullPrompt, null)
      return
    }
    const session = recordUserMessage(fullPrompt, { worktreeId, branch: branchName })
    setDraft('')
    onExecuteAgentPrompt(currentAgent, fullPrompt, session)
    void fetchRateLimits()
  }

  return (
    <div className="coco-v2-composer-dock">
      <div className="coco-v2-composer-wrap">
        <CocoComposerTray
          projectName={projectName}
          branchName={branchName}
          currentAgent={currentAgent}
          onOpenPopover={(kind, target) => openPopoverAt(kind, target)}
        />

        <div className="coco-v2-composer-card">
          <CocoComposerAttachments attachedFiles={attachedFiles} onRemove={removeAttachedFile} />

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

          <textarea
            ref={textareaRef}
            className="coco-v2-composer-textarea"
            rows={2}
            placeholder="随心输入，输入 / 唤出本机技能，Enter 发送，Shift + Enter 换行"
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

          <div className="coco-v2-composer-footer">
            <div className="coco-v2-composer-left">
              <button
                type="button"
                className="coco-v2-icon-btn"
                title="附加本地文件真实路径"
                aria-label="附加文件"
                onClick={() => fileInputRef.current?.click()}
              >
                <Plus size={15} />
              </button>

              {currentAgent.kind !== 'web' ? (
                <button
                  type="button"
                  className="coco-v2-select-trigger"
                  onClick={handleTogglePermissionMode}
                  title="点击切换执行审批模式（确认后执行 / 自动执行）"
                >
                  {permissionMode === 'approve' ? <ShieldCheck size={13} /> : <Zap size={13} />}
                  <span>{permissionMode === 'approve' ? '帮我批准' : '自动执行'}</span>
                </button>
              ) : null}

              <CocoComposerMetricsStrip
                tokenLabel={metrics.tokenLabel}
                contextChip={contextChip}
                limitLabel={metrics.limitLabel}
                activeOpenTab={openMenu === 'quota' ? quotaTab : null}
                onToggleTab={(tab, target) => openPopoverAt('quota', target, tab)}
              />
            </div>

            <CocoComposerRightControls
              isWebAgent={currentAgent.kind === 'web'}
              openMenu={openMenu}
              currentModelLabel={currentModelLabel}
              thinkingLevel={thinkingLevel}
              draft={draft}
              embeddedBridge={embeddedBridge}
              onOpenPopover={(kind, target) => openPopoverAt(kind, target)}
              onSend={handleSend}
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
        thinkingLevel={thinkingLevel}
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
        onQuotaTabChange={setQuotaTab}
        contextDiagnostics={contextDiagnostics}
        refreshingQuota={refreshingQuota}
        onRefreshQuota={() => void refreshQuota()}
        onOpenAgentSettings={openAgentSettings}
      />
    </div>
  )
}
