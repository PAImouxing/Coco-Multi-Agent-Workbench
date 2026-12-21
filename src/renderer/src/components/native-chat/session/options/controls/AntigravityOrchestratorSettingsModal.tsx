import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw } from 'lucide-react'
import {
  createDraftFromOrchestratorSettings,
  formatOrchestratorConflictSummary,
  type AntigravityOrchestratorDraft,
  type AntigravityOrchestratorFieldConflict,
  type AntigravityOrchestratorSettings,
  type AntigravityOrchestratorSettingsSnapshot
} from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import { useTeamAgentModelCatalog } from '@/components/team-preset/useTeamAgentModelCatalog'
import { deriveOrchestratorModalView } from './antigravity-orchestrator-catalog'
import { OrchestratorModelRow } from './AntigravityOrchestratorModelRow'

export type AntigravityOrchestratorSettingsModalProps = {
  open: boolean
  onClose: () => void
  onSaved?: (settings: AntigravityOrchestratorSettings) => void
}

const ANTIGRAVITY_CATALOG_AGENTS = ['antigravity'] as const
const EMPTY_DRAFT: AntigravityOrchestratorDraft = createDraftFromOrchestratorSettings({})

export function AntigravityOrchestratorSettingsModal({
  open,
  onClose,
  onSaved
}: AntigravityOrchestratorSettingsModalProps): React.JSX.Element | null {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<AntigravityOrchestratorSettingsSnapshot | null>(null)
  const [conflictDiskSnapshot, setConflictDiskSnapshot] =
    useState<AntigravityOrchestratorSettingsSnapshot | null>(null)
  const [draft, setDraft] = useState<AntigravityOrchestratorDraft>(EMPTY_DRAFT)
  const [conflicts, setConflicts] = useState<readonly AntigravityOrchestratorFieldConflict[]>([])
  const [refreshingCatalog, setRefreshingCatalog] = useState(false)

  const modelCatalog = useTeamAgentModelCatalog(ANTIGRAVITY_CATALOG_AGENTS, open)
  const catalogEntry = modelCatalog.catalogByAgent.antigravity
  const catalogUnavailable = modelCatalog.unavailableByAgent.antigravity
  const catalogLoading = modelCatalog.loadingAgents.has('antigravity') || refreshingCatalog

  const loadSnapshot = useCallback(async (signal?: { cancelled: boolean }): Promise<void> => {
    setLoading(true)
    setError(null)
    setConflicts([])
    setConflictDiskSnapshot(null)
    const reader = window.api?.antigravityAccounts?.readOrchestratorSettings
    if (!reader) {
      setLoading(false)
      setSnapshot(null)
      setDraft(EMPTY_DRAFT)
      return
    }
    try {
      const res = await reader()
      if (signal?.cancelled) {
        return
      }
      setSnapshot(res)
      setDraft(createDraftFromOrchestratorSettings(res.orchestrator))
      if (res.malformed) {
        setError(
          '检测到本机 settings.json 或 orchestrator 配置节点格式异常，为保护原有配置已禁止直接覆写，请先修复 JSON 结构。'
        )
      }
    } catch (err: unknown) {
      if (!signal?.cancelled) {
        setError(err instanceof Error ? err.message : '读取 Antigravity 编排器配置失败')
      }
    } finally {
      if (!signal?.cancelled) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    if (!open) {
      return
    }
    const signal = { cancelled: false }
    void loadSnapshot(signal)
    return () => {
      signal.cancelled = true
    }
  }, [open, loadSnapshot])

  useEffect(() => {
    if (!open) {
      return
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !saving) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, saving, onClose])

  const baseline = useMemo<AntigravityOrchestratorSettings>(
    () => snapshot?.orchestrator ?? {},
    [snapshot]
  )
  const view = useMemo(
    () =>
      deriveOrchestratorModalView({
        baseline,
        draft,
        catalogModels: catalogUnavailable ? [] : (catalogEntry?.models ?? []),
        catalogLoading
      }),
    [baseline, catalogEntry?.models, catalogLoading, catalogUnavailable, draft]
  )
  const { catalogView, plannerEffortState, executorEffortState, pendingPatch, pendingCount } = view
  const { hasIncompatibleEffort, catalogStatusText } = view

  if (!open || typeof document === 'undefined') {
    return null
  }

  const updateDraft = (patch: Partial<AntigravityOrchestratorDraft>): void => {
    setConflicts([])
    setDraft((prev) => ({ ...prev, ...patch }))
  }

  const handleRefreshCatalog = async (): Promise<void> => {
    setRefreshingCatalog(true)
    try {
      await modelCatalog.refreshAgents(ANTIGRAVITY_CATALOG_AGENTS, { forceRelist: true })
    } finally {
      setRefreshingCatalog(false)
    }
  }

  const submitSave = async (force: boolean): Promise<void> => {
    if (snapshot?.malformed || conflictDiskSnapshot?.malformed || hasIncompatibleEffort) {
      return
    }
    if (!force && conflicts.length > 0) {
      return
    }
    // Why: truly sparse save — if net diff against baseline is empty (including reverting back), close without touching disk.
    if (pendingCount === 0) {
      onClose()
      return
    }
    const updater = window.api?.antigravityAccounts?.updateOrchestratorSettings
    if (!updater) {
      setError('当前运行环境暂不支持写入本机 Antigravity 配置文件。')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const updated =
        snapshot !== null
          ? await updater(pendingPatch, { base: baseline, ...(force ? { force: true } : {}) })
          : await updater(pendingPatch)
      if (updated.conflicts && updated.conflicts.length > 0) {
        // Why: keep original edit baseline intact so force-overwrite only sends user-edited keys and never clobbers untouched external edits.
        setConflictDiskSnapshot(updated)
        setConflicts(updated.conflicts)
        return
      }
      setSnapshot(updated)
      setConflictDiskSnapshot(null)
      setDraft(createDraftFromOrchestratorSettings(updated.orchestrator))
      setConflicts([])
      onSaved?.(updated.orchestrator)
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存 Antigravity 编排器设置失败')
    } finally {
      setSaving(false)
    }
  }

  const conflictLines = formatOrchestratorConflictSummary(conflicts)

  return createPortal(
    <div
      className="coco-v2-modal-backdrop coco-orch-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose()
        }
      }}
    >
      <div
        className="coco-v2-modal coco-orch-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Antigravity 编排器设置"
      >
        <div className="coco-orch-modal-head">
          <div>
            <h2 className="coco-v2-modal-title">编排器设置</h2>
            <p className="coco-v2-modal-desc">
              安全稀疏同步本机官方 Antigravity 配置中的编排器项，绝不改动您的其他设置。
            </p>
          </div>
          <button
            type="button"
            className="coco-orch-modal-close"
            aria-label="关闭编排器设置"
            disabled={saving}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="coco-orch-catalog-bar" data-catalog-source={catalogView.source}>
          <span className="coco-orch-catalog-status">{catalogStatusText}</span>
          <button
            type="button"
            className="coco-orch-catalog-refresh"
            disabled={catalogLoading || saving}
            onClick={() => void handleRefreshCatalog()}
          >
            <RefreshCw size={12} className={catalogLoading ? 'coco-v2-spin' : undefined} />
            <span>刷新模型</span>
          </button>
        </div>

        <div className="coco-orch-modal-card">
          <div className="coco-orch-modal-row">
            <label className="coco-orch-modal-row-text" htmlFor="coco-orch-enabled-toggle">
              <div className="coco-orch-modal-row-title">
                启用编排器模式
                <span className="coco-orch-field-tag">
                  {draft.enabled === undefined ? '跟随客户端默认' : '自定义'}
                </span>
              </div>
              <div className="coco-orch-modal-row-sub">
                开启后由规划模型统筹拆分任务，执行器模型负责高速检索与写码
              </div>
            </label>
            <div className="coco-orch-modal-controls">
              {draft.enabled !== undefined ? (
                <button
                  type="button"
                  className="coco-orch-reset-btn"
                  disabled={loading || saving}
                  onClick={() => updateDraft({ enabled: undefined })}
                >
                  恢复默认
                </button>
              ) : null}
              <input
                id="coco-orch-enabled-toggle"
                type="checkbox"
                aria-label="启用编排器模式"
                checked={draft.enabled ?? true}
                disabled={loading || saving}
                onChange={(event) => updateDraft({ enabled: event.target.checked })}
              />
            </div>
          </div>

          <OrchestratorModelRow
            title="编排器模型（规划）"
            subtitle="负责规划任务、制定决策并审核结果"
            modelLabel="编排器规划模型"
            effortLabel="编排器规划思考档位"
            modelValue={draft.plannerModel}
            effortValue={draft.plannerEffort}
            modelOptions={catalogView.plannerOptions}
            effortState={plannerEffortState}
            disabled={loading || saving}
            onModelChange={(plannerModel) => updateDraft({ plannerModel })}
            onEffortChange={(plannerEffort) => updateDraft({ plannerEffort })}
          />
          <OrchestratorModelRow
            title="执行器模型（执行）"
            subtitle="负责搜索、编辑代码、构建与测试"
            modelLabel="编排器执行器模型"
            effortLabel="编排器执行器思考档位"
            modelValue={draft.executorModel}
            effortValue={draft.executorEffort}
            modelOptions={catalogView.executorOptions}
            effortState={executorEffortState}
            disabled={loading || saving}
            onModelChange={(executorModel) => updateDraft({ executorModel })}
            onEffortChange={(executorEffort) => updateDraft({ executorEffort })}
          />
        </div>

        {snapshot ? (
          <div className="coco-orch-modal-path">
            {snapshot.exists
              ? `已关联本机配置：${snapshot.settingsPath}`
              : `首次保存将自动创建：${snapshot.settingsPath}`}
            {pendingCount > 0 ? ` · 待同步 ${pendingCount} 项改动` : ' · 当前无未保存改动'}
          </div>
        ) : null}

        {conflictLines.length > 0 ? (
          <div className="coco-orch-modal-conflict" role="alert">
            <div className="coco-orch-modal-conflict-title">
              检测到配置文件已被外部修改，已中止覆写以防丢失：
            </div>
            <ul className="coco-orch-modal-conflict-list">
              {conflictLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="coco-orch-modal-conflict-actions">
              <button
                type="button"
                className="coco-v2-btn-secondary"
                disabled={saving}
                onClick={() => void loadSnapshot()}
              >
                重新加载最新配置
              </button>
              <button
                type="button"
                className="coco-v2-btn-primary"
                disabled={saving || hasIncompatibleEffort}
                onClick={() => void submitSave(true)}
              >
                仍以我的修改覆盖
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="coco-orch-modal-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="coco-v2-modal-footer">
          <button
            type="button"
            className="coco-v2-btn-secondary"
            disabled={saving}
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            className="coco-v2-btn-primary"
            disabled={
              loading ||
              saving ||
              snapshot?.malformed === true ||
              conflictDiskSnapshot?.malformed === true ||
              hasIncompatibleEffort ||
              conflicts.length > 0
            }
            onClick={() => void submitSave(false)}
          >
            {saving ? '保存中…' : '保存并同步'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
