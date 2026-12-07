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
import {
  getAllCocoAgents,
  useCocoCodexShellStore,
  type CocoAgentEntry
} from './coco-codex-shell-store'
import { resolveCocoAgentQuota, sumVaultTokensForAgent } from './coco-codex-quota-helper'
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
  onOpenTerminal: () => void
  onOpenDiff: () => void
  onExecuteAgentPrompt: (agent: CocoAgentEntry, prompt: string) => void
}): React.JSX.Element {
  const { projectName, branchName, worktreeId, onOpenTerminal, onOpenDiff, onExecuteAgentPrompt } =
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
  const localTokensByAgent = useCocoCodexShellStore((s) => s.localTokensByAgent)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const attachedFiles = useCocoCodexShellStore((s) => s.attachedFiles)
  const addAttachedFile = useCocoCodexShellStore((s) => s.addAttachedFile)
  const removeAttachedFile = useCocoCodexShellStore((s) => s.removeAttachedFile)
  const sendMessage = useCocoCodexShellStore((s) => s.sendMessage)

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
  const currentModel = selectedModelByAgent[currentAgent.id] || currentAgent.defaultModel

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

  // 实时合规微指标：融合本机 aiVault 只读会话 + claudeUsage/codexUsage + rateLimits（含 Antigravity buckets）
  const metrics = useMemo(() => {
    const local = localTokensByAgent[currentAgent.id] ?? {
      totalTokens: 0,
      contextUsed: 0,
      contextMax: 200_000
    }
    const vaultTotal = sumVaultTokensForAgent(vaultSessions, currentAgent.id)
    let totalTok = local.totalTokens + vaultTotal
    let cacheRateText = vaultTotal > 0 ? '本机实测' : '本地统计'
    if (currentAgent.id === 'claude' && claudeSummary) {
      totalTok = Math.max(totalTok, claudeSummary.inputTokens + claudeSummary.outputTokens)
      const totalIn = claudeSummary.inputTokens + claudeSummary.cacheReadTokens
      if (totalIn > 0) {
        const hit = Math.round((claudeSummary.cacheReadTokens / totalIn) * 1000) / 10
        cacheRateText = `命中 ${hit}%`
      }
    } else if (currentAgent.id === 'codex' && codexSummary) {
      totalTok = Math.max(totalTok, codexSummary.totalTokens)
      const totalIn = codexSummary.inputTokens + codexSummary.cachedInputTokens
      if (totalIn > 0) {
        const hit = Math.round((codexSummary.cachedInputTokens / totalIn) * 1000) / 10
        cacheRateText = `命中 ${hit}%`
      }
    }

    const ctxPct =
      local.contextMax > 0
        ? Math.min(100, Math.round((local.contextUsed / local.contextMax) * 100))
        : 0

    return {
      tokenLabel: `${formatCompactTokens(totalTok)} tok · ${cacheRateText}`,
      ctxLabel: `${formatCompactTokens(local.contextUsed)}/${formatCompactTokens(local.contextMax)} · ${ctxPct}%`,
      ctxPct,
      limitLabel: quotaSnapshot.shortBarText
    }
  }, [
    currentAgent,
    localTokensByAgent,
    vaultSessions,
    claudeSummary,
    codexSummary,
    quotaSnapshot.shortBarText
  ])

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
      left: Math.max(16, Math.min(rect.left, window.innerWidth - 236)),
      bottom: window.innerHeight - rect.top + 8
    })
    setOpenMenu(kind)
  }

  const handleSend = (): void => {
    const clean = draft.trim()
    if (!clean) {
      return
    }
    const fullPrompt =
      attachedFiles.length > 0 ? `[附加文件: ${attachedFiles.join(', ')}]\n${clean}` : clean
    sendMessage(fullPrompt, { worktreeId, branch: branchName, projectName })
    setDraft('')
    onExecuteAgentPrompt(currentAgent, fullPrompt)
    void fetchRateLimits()
  }

  const ringRadius = 5.5
  const ringCircumference = 2 * Math.PI * ringRadius
  const ringOffset = ringCircumference * (1 - metrics.ctxPct / 100)

  return (
    <div className="coco-v2-composer-dock">
      <div className="coco-v2-composer-wrap">
        {/* 上层浅灰单色线性托盘 */}
        <div className="coco-v2-composer-tray">
          <div className="coco-v2-tray-group">
            <span className="coco-v2-tray-btn" title="本地运行环境">
              <Laptop size={13} strokeWidth={1.75} />
              <span>此计算机</span>
            </span>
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

        {/* 下层纯白大圆角浮起输入卡 */}
        <div className="coco-v2-composer-card">
          {attachedFiles.length > 0 ? (
            <div className="coco-v2-msg-actions" style={{ marginBottom: 6 }}>
              {attachedFiles.map((file) => (
                <span key={file} className="coco-v2-branch-pill">
                  <Paperclip size={11} />
                  <span>{file}</span>
                  <button
                    type="button"
                    className="coco-v2-icon-btn"
                    style={{ width: 16, height: 16 }}
                    aria-label={`移除 ${file}`}
                    onClick={() => removeAttachedFile(file)}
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
            placeholder="随心输入，Enter 发送，Shift + Enter 换行"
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
                addAttachedFile(file.name)
              }
              e.target.value = ''
            }}
          />

          <div className="coco-v2-composer-footer">
            <div className="coco-v2-composer-left">
              <button
                type="button"
                className="coco-v2-icon-btn"
                title="附加本地文件上下文"
                aria-label="附加文件"
                onClick={() => fileInputRef.current?.click()}
              >
                <Plus size={15} />
              </button>

              <button
                type="button"
                className="coco-v2-select-trigger"
                onClick={togglePermissionMode}
                title="点击切换执行审批模式"
              >
                {permissionMode === 'approve' ? <ShieldCheck size={13} /> : <Zap size={13} />}
                <span>{permissionMode === 'approve' ? '帮我批准' : '自动执行'}</span>
              </button>

              {/* 3 项合规实时微指标（随当前代理动态联动） */}
              <div className="coco-v2-metrics-strip" aria-label="当前代理实时指标">
                <span className="coco-v2-metric-chip" title="本机累计 Token 与缓存命中率">
                  <Database size={12} strokeWidth={1.7} />
                  <span>{metrics.tokenLabel}</span>
                </span>
                <span className="coco-v2-metric-chip" title="当前会话上下文占用">
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                    <circle
                      cx="7"
                      cy="7"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="1.8"
                      className="coco-v2-ring-track"
                    />
                    <circle
                      cx="7"
                      cy="7"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="1.8"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      strokeLinecap="round"
                      transform="rotate(-90 7 7)"
                      className="coco-v2-ring-fill"
                    />
                  </svg>
                  <span>{metrics.ctxLabel}</span>
                </span>
                <span className="coco-v2-metric-chip" title="当前代理额度（按需读取）">
                  <Clock size={12} strokeWidth={1.7} />
                  <span>{metrics.limitLabel}</span>
                </span>
              </div>
            </div>

            <div className="coco-v2-composer-right">
              <button
                type="button"
                className="coco-v2-select-trigger"
                data-open={openMenu === 'model' ? 'true' : 'false'}
                onClick={(e) => openPopoverAt('model', e.currentTarget)}
              >
                <span>{currentModel}</span>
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

              <button
                type="button"
                className="coco-v2-send-btn"
                title="发送并执行"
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
        currentModel={currentModel}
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
