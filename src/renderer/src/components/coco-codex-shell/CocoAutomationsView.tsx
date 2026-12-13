import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useCocoAutomationList } from './use-coco-automation-list'
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, RefreshCw, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import type { ScheduledApiKeyStatus } from '../../../../shared/api-tokens/custom-api-tokens'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import { openExistingStructuredSession } from '@/lib/agent-session/open/open-existing-structured-session'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  createCocoAutomationFromDraft,
  type CocoAutomationTemplate
} from './coco-automations-helper'
import {
  CocoAutomationCreateDialog,
  type CocoAutomationCreateModalState
} from './CocoAutomationCreateDialog'
import { CocoAutomationDeleteDialog } from './CocoAutomationDeleteDialog'
import { CocoAutomationListRow } from './CocoAutomationListRow'
import { CocoAutomationRunCards } from './CocoAutomationRunCards'
import { CocoAutomationTemplatesGrid } from './CocoAutomationTemplatesGrid'
import {
  CocoAutomationTimelineInspector,
  type AutomationInspectorTabKey
} from './CocoAutomationTimelineInspector'
import { focusTimelineAnchorInContainer } from './coco-timeline-svg-helper'

const AutomationsPage = lazy(() => import('@/components/automations/AutomationsPage'))

export function CocoAutomationsView(): React.JSX.Element {
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const openModal = useAppStore((s) => s.openModal)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)

  const [showNative, setShowNative] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inspectorTab, setInspectorTab] = useState<AutomationInspectorTabKey>('runs-rail')
  const [scopedApiKeyStatus, setScopedApiKeyStatus] = useState<{
    agentId: string
    status: ScheduledApiKeyStatus
  } | null>(null)
  const scrollHostRef = useRef<HTMLDivElement | null>(null)
  const {
    hostTarget,
    automations,
    setAutomations,
    history,
    confirm,
    setConfirm,
    loading,
    loadError,
    busyId,
    loadAutomations,
    requestAction,
    handleToggleEnabled,
    handleRunNow,
    handleConfirmDelete
  } = useCocoAutomationList()
  const [createDraft, setCreateDraft] = useState<CocoAutomationCreateModalState | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<Automation | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const getDefaultRepoAndWorktree = () => {
    if (activeWorktreeId) {
      for (const repo of repos) {
        const hit = (worktreesByRepo[repo.id] ?? []).find((wt) => wt.id === activeWorktreeId)
        if (hit) {
          return { repoId: repo.id, workspaceId: hit.id }
        }
      }
    }
    const firstRepo = repos[0]
    const firstWts = firstRepo ? (worktreesByRepo[firstRepo.id] ?? []) : []
    const mainWt = firstWts.find((wt) => wt.isMainWorktree) ?? firstWts[0]
    return { repoId: firstRepo?.id ?? '', workspaceId: mainWt?.id ?? '' }
  }

  const openCreateModalFromTemplate = (tpl?: CocoAutomationTemplate): void => {
    setCreateError(null)
    const defaultRepoAndWorktree = getDefaultRepoAndWorktree()
    setCreateDraft({
      name: tpl?.title ?? '',
      prompt: tpl?.prompt ?? '',
      repoId: defaultRepoAndWorktree.repoId,
      workspaceMode: 'new_per_run',
      workspaceId: defaultRepoAndWorktree.workspaceId,
      agentId: tpl?.defaultAgentId ?? 'codex',
      preset: tpl?.preset ?? 'daily',
      time: tpl?.time ?? '09:00',
      dayOfWeek: tpl?.dayOfWeek ?? 1,
      maxTurns: 8,
      maxConsecutiveFailures: 3,
      tosApiKeyConfirmed: false
    })
  }

  const handleSubmitCreate = async (enableImmediately: boolean): Promise<void> => {
    if (!createDraft || creating) {
      return
    }
    setCreating(true)
    setCreateError(null)
    try {
      const created = await createCocoAutomationFromDraft(hostTarget, {
        ...createDraft,
        enableImmediately
      })
      setAutomations((prev) => [created, ...prev.filter((row) => row.id !== created.id)])
      setCreateDraft(null)
      toast.success(
        created.enabled
          ? `已创建并启用定时任务「${created.name}」`
          : `已安全存为暂停草稿「${created.name}」`
      )
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : '创建定时任务失败')
    }
    setCreating(false)
  }

  const selectedAutomation = useMemo(() => {
    if (automations.length === 0) {
      return null
    }
    return automations.find((item) => item.id === selectedId) ?? automations[0]
  }, [automations, selectedId])

  const selectedRuns = useMemo(
    () => (selectedAutomation ? (history[selectedAutomation.id] ?? []) : []),
    [history, selectedAutomation]
  )

  useEffect(() => {
    const agentId = selectedAutomation?.agentId
    const inspect = window.api.customApiTokens?.inspectScheduledKey
    if (!agentId || !inspect) {
      return
    }
    let cancelled = false
    void inspect(agentId)
      .then((status) => {
        if (!cancelled) {
          setScopedApiKeyStatus({ agentId, status })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setScopedApiKeyStatus(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [selectedAutomation?.agentId])

  const apiKeyStatus =
    selectedAutomation && scopedApiKeyStatus?.agentId === selectedAutomation.agentId
      ? scopedApiKeyStatus.status
      : null

  const handleOpenRunSession = useCallback(
    (run: AutomationRun) => {
      if (!run.chatSessionId || !run.workspaceId) {
        toast.info('该次运行未关联可打开的对话会话')
        return
      }
      const workspaceId = run.workspaceId
      void openExistingStructuredSession(
        { workspaceId, sessionId: run.chatSessionId },
        {
          target: { kind: 'local' },
          initialize: () => {
            if (activateAndRevealWorktree(workspaceId)) {
              return true
            }
            toast.error('该运行所属工作区已不存在或不可用')
            return false
          },
          present: (_outcome, result) => {
            if (result.kind === 'opened') {
              setActiveSection('chat')
            } else {
              toast.error('无法打开关联会话，可能已被清理')
            }
          },
          onError: () => {
            toast.error('打开关联会话失败')
          }
        }
      )
    },
    [setActiveSection]
  )

  const handleJumpToRun = useCallback((anchorId: string) => {
    focusTimelineAnchorInContainer(scrollHostRef.current, anchorId)
  }, [])

  if (showNative) {
    return (
      <div className="coco-v2-embedded-surface">
        <div className="coco-v2-compliance-banner">
          <span>正在管理宿主原生定时任务调度器（请确保仅绑定官方 API Key）</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => {
              setShowNative(false)
              void loadAutomations()
            }}
          >
            返回定时任务页
          </button>
        </div>
        <Suspense fallback={null}>
          <AutomationsPage />
        </Suspense>
      </div>
    )
  }

  const enabledCount = automations.filter((item) => item.enabled).length
  const showInspector = !loading && automations.length > 0 && Boolean(selectedAutomation)

  return (
    <div className="coco-tl-split-body">
      <div ref={scrollHostRef} className="coco-v2-page-scroll coco-tl-split-main">
        <div className="coco-v2-page-inner">
          <div className="coco-v2-page-header">
            <div>
              <div className="coco-v2-auto-title-row">
                <h1 className="coco-v2-page-title">定时任务</h1>
                <span className="coco-v2-tag">
                  {enabledCount} 已启用 · 共 {automations.length} 个
                </span>
              </div>
              <p className="coco-v2-page-subtitle">
                实时同步本机调度器，支持随时启停、立即运行、删除或从场景模板一键创建
              </p>
            </div>
            <div className="coco-v2-canvas-actions">
              <button
                type="button"
                className="coco-v2-btn-secondary"
                disabled={loading}
                onClick={() => void loadAutomations()}
              >
                <RefreshCw size={14} />
                <span>刷新</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-secondary"
                onClick={() => setShowNative(true)}
              >
                完整原生调度器
              </button>
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => openCreateModalFromTemplate()}
              >
                <Plus size={14} />
                <span>新建任务</span>
              </button>
            </div>
          </div>

          <div className="coco-v2-compliance-banner">
            <span className="coco-v2-item-main">
              <ShieldAlert size={15} />
              <span>
                项目任务仅通过官方 API Key
                按量计费。启用及每次执行前检查密钥，仅读取本机项目，不使用订阅。
              </span>
            </span>
          </div>

          <div>
            <div className="coco-v2-section-label">
              <span>我的定时任务</span>
              <span>{automations.length}</span>
            </div>

            {loadError ? <div className="coco-v2-error-bar">{loadError}</div> : null}

            {loading ? (
              <div className="coco-v2-empty-card">
                <p className="coco-v2-empty-desc">正在读取本机定时任务调度列表...</p>
              </div>
            ) : automations.length === 0 ? (
              <div className="coco-v2-empty-card">
                <h2 className="coco-v2-empty-title">当前暂无后台定时任务</h2>
                <p className="coco-v2-empty-desc">
                  从下方场景模板一键创建真实调度任务，或打开完整原生调度器配置复杂事件触发与前置检查脚本。
                </p>
                <div className="coco-v2-empty-actions">
                  <button
                    type="button"
                    className="coco-v2-btn-primary"
                    onClick={() => openCreateModalFromTemplate()}
                  >
                    <Plus size={14} />
                    <span>从模板创建</span>
                  </button>
                  <button
                    type="button"
                    className="coco-v2-btn-secondary"
                    onClick={() => setShowNative(true)}
                  >
                    打开完整原生调度器
                  </button>
                </div>
              </div>
            ) : (
              <div className="coco-v2-auto-list">
                {automations.map((item) => (
                  <CocoAutomationListRow
                    key={item.id}
                    item={item}
                    runs={history[item.id]}
                    repos={repos}
                    isSelected={selectedAutomation?.id === item.id}
                    isBusy={busyId === item.id}
                    confirm={confirm}
                    onSelect={() => setSelectedId(item.id)}
                    onCancelConfirm={() => setConfirm(null)}
                    onConfirmAction={(action) => {
                      setConfirm(null)
                      void (action === 'run' ? handleRunNow(item) : handleToggleEnabled(item))
                    }}
                    onRequestAction={(action) => requestAction(item, action)}
                    onRequestDelete={() => setDeleteCandidate(item)}
                  />
                ))}
              </div>
            )}
          </div>

          {selectedAutomation ? (
            <CocoAutomationRunCards
              automation={selectedAutomation}
              runs={selectedRuns}
              onOpenSession={handleOpenRunSession}
            />
          ) : null}

          <CocoAutomationTemplatesGrid onSelectTemplate={openCreateModalFromTemplate} />
        </div>

        {deleteCandidate ? (
          <CocoAutomationDeleteDialog
            name={deleteCandidate.name}
            busy={busyId === deleteCandidate.id}
            onCancel={() => setDeleteCandidate(null)}
            onConfirm={() =>
              void handleConfirmDelete(deleteCandidate).then(() => setDeleteCandidate(null))
            }
          />
        ) : null}

        {createDraft ? (
          <CocoAutomationCreateDialog
            draft={createDraft}
            repos={repos}
            worktreesByRepo={worktreesByRepo}
            creating={creating}
            errorText={createError}
            onChange={setCreateDraft}
            onClose={() => setCreateDraft(null)}
            onImportRepo={() => {
              setCreateDraft(null)
              openModal('add-repo')
            }}
            onSubmit={(enableImmediately) => void handleSubmitCreate(enableImmediately)}
          />
        ) : null}
      </div>

      {showInspector && selectedAutomation ? (
        <CocoAutomationTimelineInspector
          automation={selectedAutomation}
          runs={selectedRuns}
          apiKeyStatus={apiKeyStatus}
          activeTab={inspectorTab}
          onSelectTab={setInspectorTab}
          onJumpToRun={handleJumpToRun}
        />
      ) : null}
    </div>
  )
}
