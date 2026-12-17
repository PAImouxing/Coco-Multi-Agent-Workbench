import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type {
  AntigravityOrchestratorSettings,
  AntigravityOrchestratorSettingsSnapshot
} from '../../../../../../../shared/agent-accounts/antigravity/antigravity-orchestrator-settings'
import {
  ORCHESTRATOR_EFFORT_OPTIONS,
  ORCHESTRATOR_EXECUTOR_PRESETS,
  ORCHESTRATOR_PLANNER_PRESETS
} from './antigravity-orchestrator-menu'

export type AntigravityOrchestratorSettingsModalProps = {
  open: boolean
  onClose: () => void
  onSaved?: (settings: AntigravityOrchestratorSettings) => void
}

const DEFAULT_PLANNER_MODEL = 'Gemini 4 Neon'
const DEFAULT_PLANNER_EFFORT = 'medium'
const DEFAULT_EXECUTOR_MODEL = 'Gemini 4 Hydrogen'
const DEFAULT_EXECUTOR_EFFORT = 'low'

function withCurrentOption(presets: readonly string[], current: string): string[] {
  const trimmed = current.trim()
  if (!trimmed || presets.includes(trimmed)) {
    return [...presets]
  }
  return [trimmed, ...presets]
}

function withCurrentEffort(current: string): readonly { value: string; label: string }[] {
  const trimmed = current.trim()
  if (!trimmed || ORCHESTRATOR_EFFORT_OPTIONS.some((item) => item.value === trimmed)) {
    return ORCHESTRATOR_EFFORT_OPTIONS
  }
  return [{ value: trimmed, label: trimmed }, ...ORCHESTRATOR_EFFORT_OPTIONS]
}

export function AntigravityOrchestratorSettingsModal({
  open,
  onClose,
  onSaved
}: AntigravityOrchestratorSettingsModalProps): React.JSX.Element | null {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<AntigravityOrchestratorSettingsSnapshot | null>(null)

  const [enabled, setEnabled] = useState(true)
  const [plannerModel, setPlannerModel] = useState(DEFAULT_PLANNER_MODEL)
  const [plannerEffort, setPlannerEffort] = useState(DEFAULT_PLANNER_EFFORT)
  const [executorModel, setExecutorModel] = useState(DEFAULT_EXECUTOR_MODEL)
  const [executorEffort, setExecutorEffort] = useState(DEFAULT_EXECUTOR_EFFORT)
  const [dirtyFields, setDirtyFields] = useState<
    ReadonlySet<keyof AntigravityOrchestratorSettings>
  >(() => new Set())

  const markDirty = (field: keyof AntigravityOrchestratorSettings): void => {
    setDirtyFields((prev) => {
      if (prev.has(field)) {
        return prev
      }
      const next = new Set(prev)
      next.add(field)
      return next
    })
  }

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setDirtyFields(new Set())

    const reader = window.api?.antigravityAccounts?.readOrchestratorSettings
    if (!reader) {
      setLoading(false)
      setSnapshot(null)
      return
    }
    void reader()
      .then((res) => {
        if (cancelled) {
          return
        }
        setSnapshot(res)
        setEnabled(res.orchestrator.enabled ?? true)
        setPlannerModel(res.orchestrator.plannerModel ?? DEFAULT_PLANNER_MODEL)
        setPlannerEffort(res.orchestrator.plannerEffort ?? DEFAULT_PLANNER_EFFORT)
        setExecutorModel(res.orchestrator.executorModel ?? DEFAULT_EXECUTOR_MODEL)
        setExecutorEffort(res.orchestrator.executorEffort ?? DEFAULT_EXECUTOR_EFFORT)
        setDirtyFields(new Set())
        if (res.malformed) {
          setError(
            '检测到本机 settings.json 或 orchestrator 配置节点格式异常，为保护原有配置已禁止直接覆写，请先修复 JSON 结构。'
          )
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '读取 Antigravity 编排器配置失败')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !saving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, saving, onClose])

  const plannerOptions = useMemo(
    () => withCurrentOption(ORCHESTRATOR_PLANNER_PRESETS, plannerModel),
    [plannerModel]
  )
  const executorOptions = useMemo(
    () => withCurrentOption(ORCHESTRATOR_EXECUTOR_PRESETS, executorModel),
    [executorModel]
  )
  const plannerEffortOptions = useMemo(() => withCurrentEffort(plannerEffort), [plannerEffort])
  const executorEffortOptions = useMemo(() => withCurrentEffort(executorEffort), [executorEffort])

  if (!open || typeof document === 'undefined') {
    return null
  }

  const handleSave = async (): Promise<void> => {
    if (snapshot?.malformed) {
      return
    }
    const patch: Partial<AntigravityOrchestratorSettings> = {}
    if (dirtyFields.has('enabled')) {
      patch.enabled = enabled
    }
    if (dirtyFields.has('plannerModel')) {
      patch.plannerModel = plannerModel
    }
    if (dirtyFields.has('plannerEffort')) {
      patch.plannerEffort = plannerEffort
    }
    if (dirtyFields.has('executorModel')) {
      patch.executorModel = executorModel
    }
    if (dirtyFields.has('executorEffort')) {
      patch.executorEffort = executorEffort
    }
    // Why: truly sparse save — if user touched no fields, close without touching settings.json or materializing UI defaults.
    if (Object.keys(patch).length === 0) {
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
      const updated = await updater(patch)
      setSnapshot(updated)
      setDirtyFields(new Set())
      onSaved?.(updated.orchestrator)
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '保存 Antigravity 编排器设置失败')
    } finally {
      setSaving(false)
    }
  }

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

        <div className="coco-orch-modal-card">
          <label className="coco-orch-modal-row">
            <div className="coco-orch-modal-row-text">
              <div className="coco-orch-modal-row-title">启用编排器模式</div>
              <div className="coco-orch-modal-row-sub">
                开启后由规划模型统筹拆分任务，执行器模型负责高速检索与写码
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="启用编排器模式"
              checked={enabled}
              disabled={loading || saving}
              onChange={(event) => {
                setEnabled(event.target.checked)
                markDirty('enabled')
              }}
            />
          </label>

          <div className="coco-orch-modal-row">
            <div className="coco-orch-modal-row-text">
              <div className="coco-orch-modal-row-title">编排器模型（规划）</div>
              <div className="coco-orch-modal-row-sub">负责规划任务、制定决策并审核结果</div>
            </div>
            <div className="coco-orch-modal-controls">
              <select
                aria-label="编排器规划模型"
                className="coco-orch-select"
                value={plannerModel}
                disabled={loading || saving}
                onChange={(event) => {
                  setPlannerModel(event.target.value)
                  markDirty('plannerModel')
                }}
              >
                {plannerOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <select
                aria-label="编排器规划思考档位"
                className="coco-orch-select coco-orch-select-effort"
                value={plannerEffort}
                disabled={loading || saving}
                onChange={(event) => {
                  setPlannerEffort(event.target.value)
                  markDirty('plannerEffort')
                }}
              >
                {plannerEffortOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="coco-orch-modal-row">
            <div className="coco-orch-modal-row-text">
              <div className="coco-orch-modal-row-title">执行器模型（执行）</div>
              <div className="coco-orch-modal-row-sub">负责搜索、编辑代码、构建与测试</div>
            </div>
            <div className="coco-orch-modal-controls">
              <select
                aria-label="编排器执行器模型"
                className="coco-orch-select"
                value={executorModel}
                disabled={loading || saving}
                onChange={(event) => {
                  setExecutorModel(event.target.value)
                  markDirty('executorModel')
                }}
              >
                {executorOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <select
                aria-label="编排器执行器思考档位"
                className="coco-orch-select coco-orch-select-effort"
                value={executorEffort}
                disabled={loading || saving}
                onChange={(event) => {
                  setExecutorEffort(event.target.value)
                  markDirty('executorEffort')
                }}
              >
                {executorEffortOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {snapshot ? (
          <div className="coco-orch-modal-path">
            {snapshot.exists
              ? `已关联本机配置：${snapshot.settingsPath}`
              : `首次保存将自动创建：${snapshot.settingsPath}`}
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
            disabled={loading || saving || snapshot?.malformed === true}
            onClick={() => void handleSave()}
          >
            {saving ? '保存中…' : '保存并同步'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
