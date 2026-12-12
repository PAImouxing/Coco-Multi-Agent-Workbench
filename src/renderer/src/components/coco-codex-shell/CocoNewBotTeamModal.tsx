import React, { useState } from 'react'
import { FolderOpen, X } from 'lucide-react'
import {
  PIPELINE_TEMPLATES,
  type PipelineTemplateId
} from '../../../../shared/pipelines/pipeline-templates'

export function CocoNewBotTeamModal(props: {
  open: boolean
  defaultProjectDir: string
  onClose: () => void
  onCreate: (input: { name: string; templateId: PipelineTemplateId; projectDir: string }) => void
}): React.JSX.Element | null {
  const { open, defaultProjectDir, onClose, onCreate } = props
  const [name, setName] = useState('')
  const [templateId, setTemplateId] = useState<PipelineTemplateId>('plan-code-gate-review')
  const [projectDir, setProjectDir] = useState(defaultProjectDir)

  if (!open) {
    return null
  }

  const effectiveDir = projectDir || defaultProjectDir

  const handlePickDir = async (): Promise<void> => {
    const picked = await window.api?.pipelines?.pickProjectDir()
    if (picked) {
      setProjectDir(picked)
    }
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    onCreate({
      name: name.trim(),
      templateId,
      projectDir: effectiveDir.trim()
    })
    setName('')
    onClose()
  }

  return (
    <div
      className="coco-v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="新建 Bot 团队（机械流水线）"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <form className="coco-v2-modal coco-v2-bt-modal" onSubmit={handleSubmit}>
        <div className="coco-v2-bt-modal-head">
          <h2 className="coco-v2-modal-title">新建 Bot 团队（机械流水线）</h2>
          <button
            type="button"
            className="coco-v2-icon-btn"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <p className="coco-v2-modal-desc">
          每步上下文清零并按契约文件接力；自动装配当前电脑已就绪的 CLI 或自定义 API 令牌模型。
        </p>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-bt-new-name">
            流水线名称（留空使用模板名）
          </label>
          <input
            id="coco-bt-new-name"
            className="coco-v2-input"
            placeholder="例如：需求规划 → 隔离写码 → 门禁交付"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-bt-new-tpl">
            起始角色槽位模板
          </label>
          <select
            id="coco-bt-new-tpl"
            className="coco-v2-input"
            value={templateId}
            onChange={(event) => setTemplateId(event.target.value as PipelineTemplateId)}
          >
            {PIPELINE_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name}（{tpl.stepCount} 步）
              </option>
            ))}
          </select>
        </div>

        <div className="coco-v2-field">
          <label className="coco-v2-field-label" htmlFor="coco-bt-new-dir">
            目标工作目录
          </label>
          <div className="coco-v2-bt-dir-row">
            <input
              id="coco-bt-new-dir"
              className="coco-v2-input"
              placeholder="请选择本地文件夹或 Git 仓库路径"
              value={effectiveDir}
              onChange={(event) => setProjectDir(event.target.value)}
            />
            <button
              type="button"
              className="coco-v2-btn-secondary"
              onClick={() => void handlePickDir()}
            >
              <FolderOpen size={14} />
              <span>选择</span>
            </button>
          </div>
        </div>

        <div className="coco-v2-bt-modal-note">
          • <strong>零 CLI 也能完整运行</strong>：本机 CLI 与「自定义 API 令牌」平权可选。
          <br />• <strong>写码强制隔离</strong>：Git 仓库自动建隔离 Worktree，非 Git
          目录自动切快照沙箱，结束后由你审核真实 Diff 再应用。
        </div>

        <div className="coco-v2-modal-footer">
          <button type="button" className="coco-v2-btn-secondary" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="coco-v2-btn-primary">
            创建 Bot 团队
          </button>
        </div>
      </form>
    </div>
  )
}
