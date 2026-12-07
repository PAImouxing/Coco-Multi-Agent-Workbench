import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  ChevronDown,
  Clock,
  Database,
  Ellipsis,
  Folder,
  Laptop,
  Paperclip,
  Plus,
  ShieldCheck,
  X,
  Zap
} from 'lucide-react'
import { useAppStore } from '@/store/index'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useTeamAgentModelCatalog } from '@/components/team-preset/useTeamAgentModelCatalog'
import {
  DEFAULT_MODEL_SENTINEL,
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoAgentEntry,
  type CocoRecentSession
} from './coco-codex-shell-store'
import { resolveCocoAgentQuota, sumVaultTokensForAgent } from './coco-codex-quota-helper'
import {
  formatPromptWithAttachments,
  resolveAttachedFileEntry,
  resolveTuiAgentForCocoEntry
} from './coco-native-chat-launcher'
import { CocoAgentIcon } from './CocoAgentIcons'
import { CocoComposerMenus, type ComposerDropdownKind } from './CocoComposerMenus'

type DropdownKind = ComposerDropdownKind

function formatCompactTokens(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`
  }
  return `${value}`
}

export function CocoCodexComposer(props: {
  projectName: string
  branchName: string
  worktreeId?: string
  hostLabel: string
  onOpenSettings: () => void
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onExecuteAgentPrompt: (
    agent: CocoAgentEntry,
    prompt: string,
    session: CocoRecentSession | null
  ) => void
}): React.JSX.Element {
  const {
    projectName,
    branchName,
    worktreeId,
    hostLabel,
    onOpenSettings,
    onOpenTerminal,
    onOpenDiff,
    onExecuteAgentPrompt
  } = props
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
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number }>({ left: 0, bottom: 0 })
  const menuRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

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

  const allWorktrees = useMemo(() => {
    const out: { id: string; displayName: string; branch: string }[] = []
    for (const repo of repos) {
      for (const wt of worktreesByRepo[repo.id] ?? []) {
        out.push({
          id: wt.id,
          displayName: wt.displayName || repo.displayName,
          branch: wt.branch || 'main'
        })
      }
    }
    return out
  }, [repos, worktreesByRepo])

  const quotaSnapshot = useMemo(
    () => resolveCocoAgentQuota(currentAgent, rateLimits),
    [currentAgent, rateLimits]
  )

  // 仅呈现本机可核验的真实 Token 与真实额度，零前端编造估算
  const metrics = useMemo(() => {
    const vaultTotal = sumVaultTokensForAgent(vaultSessions, currentAgent.id)
    let totalTok = vaultTotal
    let cacheRateText = vaultTotal > 0 ? '本机实测' : '暂无历史统计'
    if (currentAgent.id === 'claude' && claudeSummary) {
      totalTok = Math.max(totalTok, claudeSummary.inputTokens + claudeSummary.outputTokens)
      const totalIn = claudeSummary.inputTokens + claudeSummary.cacheReadTokens
      if (totalIn > 0) {
        const hit = Math.round((claudeSummary.cacheReadTokens / totalIn) * 1000) / 10
        cacheRateText = `缓存 ${hit}%`
      }
    } else if (currentAgent.id === 'codex' && codexSummary) {
      totalTok = Math.max(totalTok, codexSummary.totalTokens)
      const totalIn = codexSummary.inputTokens + codexSummary.cachedInputTokens
      if (totalIn > 0) {
        const hit = Math.round((codexSummary.cachedInputTokens / totalIn) * 1000) / 10
        cacheRateText = `缓存 ${hit}%`
      }
    }
    return {
      tokenLabel:
        totalTok > 0 ? `${formatCompactTokens(totalTok)} tok · ${cacheRateText}` : cacheRateText,
      limitLabel: quotaSnapshot.shortBarText
    }
  }, [currentAgent.id, vaultSessions, claudeSummary, codexSummary, quotaSnapshot.shortBarText])

  useEffect(() => {
    if (!openMenu) {
      return
    }
    const handleOutside = (event: MouseEvent): void => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setOpenMenu(null)
      }
    }
    const handleEsc = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpenMenu(null)
      }
    }
    window.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      window.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [openMenu])

  const openPopoverAt = (kind: Exclude<DropdownKind, null>, target: HTMLElement): void => {
    if (openMenu === kind) {
      setOpenMenu(null)
      return
    }
    const rect = target.getBoundingClientRect()
    setMenuPos({
      left: Math.max(16, Math.min(rect.left, window.innerWidth - 240)),
      bottom: window.innerHeight - rect.top + 8
    })
    setOpenMenu(kind)
  }

  const handleSend = (): void => {
    const clean = draft.trim()
    if (!clean) {
      return
    }
    const fullPrompt = formatPromptWithAttachments(clean, attachedFiles)
    const session = recordUserMessage(fullPrompt, { worktreeId, branch: branchName })
    setDraft('')
    onExecuteAgentPrompt(currentAgent, fullPrompt, session)
    void fetchRateLimits()
  }

  return (
    <div className="coco-v2-composer-dock">
      <div className="coco-v2-composer-wrap">
        <div className="coco-v2-composer-tray">
          <div className="coco-v2-tray-group">
            <button
              type="button"
              className="coco-v2-tray-btn"
              title="查看执行主机与连接设置"
              onClick={onOpenSettings}
            >
              <Laptop size={13} strokeWidth={1.75} />
              <span>{hostLabel}</span>
            </button>
            <button
              type="button"
              className="coco-v2-tray-btn"
              title={`切换项目或分支：${projectName} (${branchName})`}
              onClick={(e) => openPopoverAt('project', e.currentTarget)}
            >
              <Folder size={13} strokeWidth={1.75} />
              <span>{projectName}</span>
              <ChevronDown size={11} />
            </button>
            <button
              type="button"
              className="coco-v2-tray-btn"
              onClick={(e) => openPopoverAt('agent', e.currentTarget)}
            >
              <CocoAgentIcon agent={currentAgent} />
              <span>{currentAgent.name}</span>
              <ChevronDown size={12} />
            </button>
          </div>

          <button
            type="button"
            className="coco-v2-tray-btn"
            title="Worktree 与原生工具"
            aria-label="Worktree 与原生工具"
            onClick={(e) => openPopoverAt('trayMore', e.currentTarget)}
          >
            <Ellipsis size={14} />
          </button>
        </div>

        <div className="coco-v2-composer-card">
          {attachedFiles.length > 0 ? (
            <div className="coco-v2-msg-actions" style={{ marginBottom: 6 }}>
              {attachedFiles.map((file) => (
                <span key={file.path} className="coco-v2-branch-pill" title={file.path}>
                  <Paperclip size={11} />
                  <span>{file.name}</span>
                  <button
                    type="button"
                    className="coco-v2-icon-btn"
                    style={{ width: 16, height: 16 }}
                    aria-label={`移除 ${file.name}`}
                    onClick={() => removeAttachedFile(file.path)}
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <textarea
            className="coco-v2-composer-textarea"
            rows={2}
            placeholder="随心输入，Enter 发送至原生结构化对话，Shift + Enter 换行"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (isImeOwnedKeyboardEvent(e)) {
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
                  onClick={togglePermissionMode}
                  title="点击切换执行审批模式（真实下发至原生对话 permissionMode）"
                >
                  {permissionMode === 'approve' ? <ShieldCheck size={13} /> : <Zap size={13} />}
                  <span>{permissionMode === 'approve' ? '帮我批准' : '自动执行'}</span>
                </button>
              ) : null}

              <div className="coco-v2-metrics-strip" aria-label="当前代理真实指标">
                <span className="coco-v2-metric-chip" title="本机真实累计 Token 与缓存命中率">
                  <Database size={12} strokeWidth={1.7} />
                  <span>{metrics.tokenLabel}</span>
                </span>
                <span className="coco-v2-metric-chip" title="当前代理额度（按需读取）">
                  <Clock size={12} strokeWidth={1.7} />
                  <span>{metrics.limitLabel}</span>
                </span>
              </div>
            </div>

            <div className="coco-v2-composer-right">
              {currentAgent.kind !== 'web' ? (
                <>
                  <button
                    type="button"
                    className="coco-v2-select-trigger"
                    data-open={openMenu === 'model' ? 'true' : 'false'}
                    onClick={(e) => openPopoverAt('model', e.currentTarget)}
                  >
                    <span>{currentModelLabel}</span>
                    <ChevronDown size={12} />
                  </button>

                  <button
                    type="button"
                    className="coco-v2-select-trigger"
                    data-open={openMenu === 'thinking' ? 'true' : 'false'}
                    onClick={(e) => openPopoverAt('thinking', e.currentTarget)}
                  >
                    <span>{thinkingLevel}</span>
                    <ChevronDown size={12} />
                  </button>
                </>
              ) : null}

              <button
                type="button"
                className="coco-v2-send-btn"
                title="发送并启动原生对话"
                aria-label="发送消息"
                disabled={!draft.trim()}
                onClick={handleSend}
              >
                <ArrowUp size={15} strokeWidth={2.2} />
              </button>
            </div>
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
        onSelectModel={setAgentModel}
        onSelectThinking={setThinkingLevel}
        onOpenTerminal={onOpenTerminal}
        onOpenDiff={onOpenDiff}
      />
    </div>
  )
}
