import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useCocoAutomationList } from './use-coco-automation-list'
import React, { Suspense, useState } from 'react'
import { Play, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Automation } from '../../../../shared/automations/automation-definition'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '@/store/index'
import {
  countRecentConsecutiveFailures,
  normalizeCocoAutomationMaxFailures
} from '../../../../shared/automations/coco-automation-guard'
import {
  createCocoAutomationFromDraft,
  formatCocoAutomationScheduleSummary,
  resolveCocoAutomationAgentLabel,
  resolveCocoAutomationRepoName,
  type CocoAutomationTemplate
} from './coco-automations-helper'
import {
  CocoAutomationCreateDialog,
  type CocoAutomationCreateModalState
} from './CocoAutomationCreateDialog'
import { CocoAutomationDeleteDialog } from './CocoAutomationDeleteDialog'
import { CocoAutomationTemplatesGrid } from './CocoAutomationTemplatesGrid'

const AutomationsPage = lazy(() => import('@/components/automations/AutomationsPage'))

export function CocoAutomationsView(): React.JSX.Element {
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const openModal = useAppStore((s) => s.openModal)

  const [showNative, setShowNative] = useState(false)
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

  return (
    <div className="coco-v2-page-scroll">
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
              {automations.map((item) => {
                const runs = history[item.id]
                const last = runs?.[0]
                const stopped =
                  !item.enabled &&
                  runs &&
                  countRecentConsecutiveFailures(
                    runs.filter((row) => row.createdAt > (item.cocoGuard?.resetAt ?? 0))
                  ) >= normalizeCocoAutomationMaxFailures(item.cocoGuard?.maxConsecutiveFailures)
                const execution = !runs
                  ? '记录不可用'
                  : !last
                    ? '尚未执行'
                    : last.status === 'completed'
                      ? '上次成功'
                      : last.status === 'dispatch_failed'
                        ? '上次失败'
                        : last.status === 'pending'
                          ? '等待执行'
                          : last.status === 'dispatching'
                            ? '提交中'
                            : last.status === 'dispatched'
                              ? '执行中'
                              : '上次跳过'
                const isBusy = busyId === item.id
                const repoName = resolveCocoAutomationRepoName(item, repos)
                const agentLabel = resolveCocoAutomationAgentLabel(item.agentId)
                const scheduleText = formatCocoAutomationScheduleSummary(item.rrule)
                return (
                  <div key={item.id} className="coco-v2-auto-row">
                    <div className="coco-v2-auto-main">
                      <div className="coco-v2-auto-title-row">
                        <span
                          className="coco-v2-status-dot"
                          data-state={item.enabled ? 'active' : 'idle'}
                        />
                        <span className="coco-v2-card-title">{item.name}</span>
                        <span className="coco-v2-tag">{repoName}</span>
                        <span className="coco-v2-tag">
                          {item.workspaceMode === 'new_per_run'
                            ? '每次隔离 Worktree'
                            : '复用工作区'}
                        </span>
                        <span className="coco-v2-tag">{agentLabel}</span>
                      </div>
                      <div className="coco-v2-auto-meta-row">
                        <span>{scheduleText}</span>
                        <span>{execution}</span>
                        {item.rrule ? (
                          <span className="coco-v2-rrule-code" title={item.rrule}>
                            {item.rrule}
                          </span>
                        ) : null}
                        <span>
                          {item.enabled && item.nextRunAt
                            ? `下次运行：${new Date(item.nextRunAt).toLocaleString()}`
                            : stopped
                              ? '连续失败已停止'
                              : item.enabled
                                ? '等待调度'
                                : '已暂停'}
                        </span>
                      </div>
                    </div>

                    {confirm?.id === item.id && confirm.version === item.updatedAt ? (
                      <div className="coco-v2-canvas-actions">
                        <span>官方 API 按量计费</span>
                        <button
                          type="button"
                          className="coco-v2-btn-secondary"
                          onClick={() => setConfirm(null)}
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          className="coco-v2-btn-primary"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirm(null)
                            void (confirm.action === 'run'
                              ? handleRunNow(item)
                              : handleToggleEnabled(item))
                          }}
                        >
                          确认{confirm.action === 'run' ? '运行' : '启用'}
                        </button>
                      </div>
                    ) : (
                      <div className="coco-v2-canvas-actions">
                        <button
                          type="button"
                          className="coco-v2-switch-pill"
                          data-enabled={item.enabled ? 'true' : 'false'}
                          disabled={isBusy}
                          onClick={() => requestAction(item, 'enable')}
                        >
                          {item.enabled ? '已启用' : stopped ? '恢复' : '启用'}
                        </button>
                        <button
                          type="button"
                          className="coco-v2-btn-secondary coco-v2-btn-compact"
                          disabled={isBusy}
                          onClick={() => requestAction(item, 'run')}
                        >
                          <Play size={11} />
                          <span>{last?.status === 'dispatch_failed' ? '重跑' : '立即运行'}</span>
                        </button>
                        <button
                          type="button"
                          className="coco-v2-btn-ghost-danger"
                          disabled={isBusy}
                          onClick={() => setDeleteCandidate(item)}
                          aria-label={`删除 ${item.name}`}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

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
  )
}
