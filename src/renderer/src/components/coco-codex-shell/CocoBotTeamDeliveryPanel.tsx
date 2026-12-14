import React, { useEffect, useMemo, useState } from 'react'
import type { PipelineRunRecord } from '../../../../shared/pipelines/pipeline-types'

export function CocoBotTeamDeliveryPanel(props: {
  run: PipelineRunRecord
  busy: boolean
  onApproveApply: () => void
  onKeepBranch: () => void
  onDiscard: () => void
  onRejectRerun: (feedback: string) => void
}): React.JSX.Element {
  const { run, busy, onApproveApply, onKeepBranch, onDiscard, onRejectRerun } = props
  const [activeTab, setActiveTab] = useState<string>('diff')
  const [artifactText, setArtifactText] = useState<string>('')
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectFeedback, setRejectFeedback] = useState('')
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false)

  const artifactTabs = useMemo(
    () =>
      run.steps
        .filter((step) => step.outputArtifactPath)
        .map((step) => ({
          id: step.stepId,
          fileName: step.outputArtifactPath!.split(/[\\/]/).pop() ?? step.name,
          preview: step.outputPreview || step.logTail
        })),
    [run.steps]
  )

  useEffect(() => {
    if (activeTab === 'diff') {
      return
    }
    const found = artifactTabs.find((item) => item.id === activeTab)
    if (!found) {
      return
    }
    let cancelled = false
    setArtifactText(found.preview || '正在读取产物…')
    void window.api?.pipelines
      ?.readArtifact({ runId: run.id, fileName: found.fileName })
      .then((content) => {
        if (!cancelled && content) {
          setArtifactText(content)
        }
      })
      .catch(() => {
        // Keep preview fallback
      })
    return () => {
      cancelled = true
    }
  }, [activeTab, artifactTabs, run.id, run.updatedAt])

  const isGitWorktree = run.isolation?.kind === 'git-worktree'
  const isolationBadge =
    run.isolation?.kind === 'git-worktree'
      ? `Git Worktree · ${run.isolation.branchName ?? ''}`
      : run.isolation?.kind === 'snapshot-sandbox'
        ? '非 Git 目录 · 快照沙箱隔离'
        : '纯只读模式'

  return (
    <div className="coco-v2-bt-delivery">
      <div className="coco-v2-bt-delivery-head">
        <div className="coco-v2-bt-delivery-title-wrap">
          <strong className="coco-v2-bt-delivery-title">本次成果与改动确认</strong>
          <span
            className="coco-v2-bt-badge"
            data-tone={
              isGitWorktree ? 'write' : run.isolation?.kind === 'snapshot-sandbox' ? 'warn' : 'ok'
            }
          >
            {isolationBadge}
          </span>
          {run.retryNotice ? (
            <span className="coco-v2-bt-badge" data-tone="ok">
              {run.retryNotice}
            </span>
          ) : null}
        </div>

        <div className="coco-v2-bt-delivery-tabs">
          <button
            type="button"
            className="coco-v2-bt-delivery-tab"
            data-active={activeTab === 'diff' ? 'true' : 'false'}
            onClick={() => setActiveTab('diff')}
          >
            隔离 Diff（{run.diffs.length}）
          </button>
          {artifactTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="coco-v2-bt-delivery-tab"
              data-active={activeTab === tab.id ? 'true' : 'false'}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.fileName}
            </button>
          ))}
        </div>
      </div>

      <div className="coco-v2-bt-delivery-content">
        {activeTab === 'diff' ? (
          run.diffs.length > 0 ? (
            run.diffs.map((file) => (
              <div key={file.path} className="coco-v2-bt-diff-file">
                <div className="coco-v2-bt-diff-file-head">
                  <span>{file.path}</span>
                  <span className="coco-v2-bt-diff-stat">
                    +{file.additions} -{file.deletions}
                  </span>
                </div>
                <div className="coco-v2-bt-diff-body">
                  {file.patch.split(/\r?\n/).map((line, idx) => {
                    const tone =
                      line.startsWith('+') && !line.startsWith('+++')
                        ? 'add'
                        : line.startsWith('-') && !line.startsWith('---')
                          ? 'del'
                          : 'ctx'
                    return (
                      <div key={idx} className="coco-v2-bt-diff-line" data-tone={tone}>
                        {line || ' '}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))
          ) : (
            <div className="coco-v2-bt-muted-note">本次运行未产生工作区文件改动。</div>
          )
        ) : (
          <pre className="coco-v2-bt-artifact-pre">{artifactText || '暂无输出内容'}</pre>
        )}
      </div>

      {rejectOpen ? (
        <div className="coco-v2-bt-reject-bar">
          <input
            type="text"
            className="coco-v2-input"
            placeholder="输入修改意见，将回退至隔离写码步骤继续调整…"
            value={rejectFeedback}
            onChange={(event) => setRejectFeedback(event.target.value)}
          />
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => setRejectOpen(false)}
          >
            取消
          </button>
          <button
            type="button"
            className="coco-v2-btn-primary"
            disabled={busy}
            onClick={() => {
              onRejectRerun(rejectFeedback)
              setRejectFeedback('')
              setRejectOpen(false)
            }}
          >
            确认打回重跑
          </button>
        </div>
      ) : null}

      <div className="coco-v2-bt-delivery-foot">
        <div className="coco-v2-bt-delivery-status">
          {run.status === 'applied'
            ? '已放进项目，临时目录已清理。'
            : run.status === 'kept_branch'
              ? `已保留分支 ${run.isolation?.branchName ?? ''}，原项目未改动。`
              : run.status === 'discarded'
                ? '已丢弃本次改动，原项目保持原样。'
                : `原项目目前未改动。确认上方 ${run.diffs.length} 个文件改动无误后，再决定是否放进项目：`}
        </div>

        {run.status === 'awaiting_approval' ? (
          <div className="coco-v2-bt-delivery-actions">
            <button
              type="button"
              className="coco-v2-btn-secondary"
              disabled={busy}
              onClick={() => setRejectOpen((v) => !v)}
            >
              提意见让它改
            </button>
            {isGitWorktree ? (
              <button
                type="button"
                className="coco-v2-btn-secondary"
                disabled={busy}
                onClick={onKeepBranch}
              >
                先存到分支
              </button>
            ) : null}
            {confirmDiscardOpen ? (
              <>
                <button
                  type="button"
                  className="coco-v2-btn-secondary"
                  disabled={busy}
                  onClick={() => setConfirmDiscardOpen(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="coco-v2-btn-secondary coco-v2-bt-danger-btn"
                  disabled={busy}
                  onClick={() => {
                    setConfirmDiscardOpen(false)
                    onDiscard()
                  }}
                >
                  确认丢弃（不可撤回）
                </button>
              </>
            ) : (
              <button
                type="button"
                className="coco-v2-btn-secondary coco-v2-bt-danger-btn"
                disabled={busy}
                onClick={() => setConfirmDiscardOpen(true)}
              >
                丢弃改动
              </button>
            )}
            <button
              type="button"
              className="coco-v2-btn-primary"
              disabled={busy}
              onClick={onApproveApply}
            >
              {run.diffs.length > 0
                ? `确认放进项目（改 ${run.diffs.length} 个文件）`
                : '确认放进项目'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
