import React, { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Save } from 'lucide-react'
import { toast } from 'sonner'
import { runWithFinally } from './coco-async-finally'
import type {
  MultiModelTeamGroup,
  TeamGroupMemoryPaths
} from '../../../../shared/orchestration/multi-model-team-groups'

type MemoryFileTab = 'baseline' | 'stateLog'

export function CocoTeamMemoryCard(props: {
  group: MultiModelTeamGroup
  isolateWithinProject: boolean
  memoryPaths: TeamGroupMemoryPaths | null
  onMemoryPathsChange: (paths: TeamGroupMemoryPaths | null) => void
  onSkillSyncedChange: (synced: boolean) => void
}): React.JSX.Element {
  const { group, isolateWithinProject, memoryPaths, onMemoryPathsChange, onSkillSyncedChange } =
    props
  const [memoryTab, setMemoryTab] = useState<MemoryFileTab>('baseline')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [initialized, setInitialized] = useState(false)
  const [baselineText, setBaselineText] = useState('')
  const [stateLogText, setStateLogText] = useState('')
  const [errorText, setErrorText] = useState<string | null>(null)

  const loadMemory = useCallback(async () => {
    setLoading(true)
    setErrorText(null)
    await runWithFinally(
      async () => {
        try {
          const res = await window.api.skills.teamGroupReadMemory({
            groupId: group.id,
            projectDir: group.projectDir,
            isolateWithinProject,
            skillId: group.skillId
          })
          if (!res.ok) {
            setErrorText(res.error)
            onMemoryPathsChange(null)
            return
          }
          onMemoryPathsChange(res.paths)
          setInitialized(res.initialized)
          setBaselineText(res.baseline)
          setStateLogText(res.stateLog)
          if (typeof res.skillSynced === 'boolean') {
            onSkillSyncedChange(res.skillSynced)
          }
        } catch (error) {
          setErrorText(error instanceof Error ? error.message : '读取本群记忆库失败')
        }
      },
      () => setLoading(false)
    )
  }, [
    group.id,
    group.projectDir,
    group.skillId,
    isolateWithinProject,
    onMemoryPathsChange,
    onSkillSyncedChange
  ])

  useEffect(() => {
    void loadMemory()
  }, [loadMemory])

  const handleInit = async (): Promise<void> => {
    setSaving(true)
    await runWithFinally(
      async () => {
        const res = await window.api.skills.teamGroupInitMemory({
          groupId: group.id,
          groupName: group.name,
          projectDir: group.projectDir,
          isolateWithinProject
        })
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        toast.success(
          res.gitExcludeUpdated
            ? '已初始化本群记忆库（BASELINE.md / STATE_LOG.md）并写入 .git/info/exclude'
            : '已初始化本群记忆库（BASELINE.md / STATE_LOG.md）'
        )
        await loadMemory()
      },
      () => setSaving(false)
    )
  }

  const handleSave = async (): Promise<void> => {
    setSaving(true)
    await runWithFinally(
      async () => {
        const res = await window.api.skills.teamGroupSaveMemory({
          groupId: group.id,
          projectDir: group.projectDir,
          isolateWithinProject,
          baseline: baselineText,
          stateLog: stateLogText
        })
        if (!res.ok) {
          toast.error(res.error)
          return
        }
        setInitialized(true)
        toast.success('已保存本群记忆库（BASELINE.md / STATE_LOG.md）')
      },
      () => setSaving(false)
    )
  }

  return (
    <section className="coco-v2-section-card">
      <div className="coco-v2-section-head">
        <div className="coco-v2-section-head-left">
          <span>群独立记忆库（真实共享黑板）</span>
          <span className="coco-v2-tag" title={memoryPaths?.memoryDir || '未初始化记忆库路径'}>
            {memoryPaths?.memoryDir || '待初始化'}
          </span>
        </div>
        <div className="coco-v2-canvas-actions">
          {initialized ? (
            <>
              <div className="coco-v2-tab-strip">
                <button
                  type="button"
                  className="coco-v2-tab-btn"
                  data-active={memoryTab === 'baseline' ? 'true' : 'false'}
                  onClick={() => setMemoryTab('baseline')}
                >
                  BASELINE.md
                </button>
                <button
                  type="button"
                  className="coco-v2-tab-btn"
                  data-active={memoryTab === 'stateLog' ? 'true' : 'false'}
                  onClick={() => setMemoryTab('stateLog')}
                >
                  STATE_LOG.md
                </button>
              </div>
              <button
                type="button"
                className="coco-v2-btn-secondary coco-v2-btn-compact"
                disabled={loading || saving}
                onClick={() => void loadMemory()}
              >
                <RefreshCw size={12} />
                <span>刷新</span>
              </button>
              <button
                type="button"
                className="coco-v2-btn-primary coco-v2-btn-compact"
                disabled={loading || saving}
                onClick={() => void handleSave()}
              >
                <Save size={12} />
                <span>{saving ? '保存中...' : '保存落盘'}</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="coco-v2-section-body">
        {errorText ? <div className="coco-v2-error-bar">{errorText}</div> : null}
        {loading ? (
          <div className="coco-v2-empty-card">
            <p className="coco-v2-empty-desc">正在读取本群落盘记忆库...</p>
          </div>
        ) : initialized ? (
          <textarea
            className="coco-v2-memory-editor"
            value={memoryTab === 'baseline' ? baselineText : stateLogText}
            onChange={(event) => {
              if (memoryTab === 'baseline') {
                setBaselineText(event.target.value)
              } else {
                setStateLogText(event.target.value)
              }
            }}
            placeholder={
              memoryTab === 'baseline'
                ? '在此维护本群基线大纲（BASELINE.md）...'
                : '在此维护本群滚动变更日志（STATE_LOG.md）...'
            }
          />
        ) : (
          <div className="coco-v2-empty-card">
            <h3 className="coco-v2-empty-title">本群尚未初始化独立记忆库</h3>
            <p className="coco-v2-empty-desc">
              初始化后将在本地创建真实的 BASELINE.md 与 STATE_LOG.md，并自动写入
              .git/info/exclude，零污染仓库提交。
            </p>
            <div className="coco-v2-empty-actions">
              <button
                type="button"
                className="coco-v2-btn-primary"
                disabled={saving}
                onClick={() => void handleInit()}
              >
                <span>{saving ? '初始化中...' : '初始化本群记忆库'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
