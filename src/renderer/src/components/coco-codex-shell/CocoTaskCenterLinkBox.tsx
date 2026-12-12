import React from 'react'
import { Link2 } from 'lucide-react'
import type { TaskLinkCandidate } from '../../../../shared/task-center/task-center-types'

export function CocoTaskCenterLinkBox(props: {
  heading: string
  description?: string
  candidates: readonly TaskLinkCandidate[]
  previewCandidateId: string | null
  taskId?: string
  onPreview: (sessionId: string | null) => void
  onConfirm: (candidate: TaskLinkCandidate, taskId?: string) => void
}): React.JSX.Element {
  const { heading, description, candidates, previewCandidateId, taskId, onPreview, onConfirm } =
    props

  return (
    <div data-ct="link-box">
      <Link2 size={20} strokeWidth={1.75} />
      <strong>{heading}</strong>
      {description ? <p data-ct="empty-text">{description}</p> : null}
      <div data-ct="candidate-list">
        {candidates.map((cand) => {
          const isPreview = previewCandidateId === cand.sessionId
          return (
            <div key={cand.sessionId} data-ct="candidate-card">
              <div>
                <strong>{cand.title}</strong>
                <p data-ct="candidate-meta">
                  {cand.projectName} · S-{cand.sessionId.slice(0, 6)} · {cand.agentName}
                </p>
                {isPreview ? (
                  <p data-ct="candidate-confirm-note">
                    来源工作区 {cand.workspaceName} · 仅建立只读引用，保留原会话。
                  </p>
                ) : null}
              </div>
              <div data-ct="candidate-actions">
                {isPreview ? (
                  <>
                    <button type="button" data-ct="action-btn" onClick={() => onPreview(null)}>
                      取消
                    </button>
                    <button
                      type="button"
                      data-ct="action-btn"
                      data-primary="true"
                      onClick={() => onConfirm(cand, taskId)}
                    >
                      确认关联
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-ct="action-btn"
                    onClick={() => onPreview(cand.sessionId)}
                  >
                    核对来源
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
