import React from 'react'
import { Check, RotateCcw, X } from 'lucide-react'
import type {
  BotPipelineStep,
  PipelineModelOption,
  PipelineStepExecutionRecord
} from '../../../../shared/pipelines/pipeline-types'
import { formatPipelineDuration, splitPipelineModelGroups } from './coco-bot-team-helper'

export function CocoBotTeamStepCard(props: {
  step: BotPipelineStep
  index: number
  execution: PipelineStepExecutionRecord | null
  models: readonly PipelineModelOption[]
  canDelete: boolean
  disabled: boolean
  onChangeModel: (stepId: string, modelId: string) => void
  onChangeCommand: (stepId: string, command: string) => void
  onDelete: (stepId: string) => void
}): React.JSX.Element {
  const {
    step,
    index,
    execution,
    models,
    canDelete,
    disabled,
    onChangeModel,
    onChangeCommand,
    onDelete
  } = props

  const { cliModels, apiModels, webModels } = splitPipelineModelGroups(models)
  const selectedModel = models.find((item) => item.id === step.modelId) ?? null
  const modelReady = step.kind !== 'agent' || Boolean(selectedModel?.available)
  const status = execution?.status ?? 'idle'
  const durationLabel = execution ? formatPipelineDuration(execution.durationMs) : ''

  return (
    <div className="coco-v2-bt-step-wrap">
      {index > 0 ? (
        <div className="coco-v2-bt-connector">
          <span className="coco-v2-bt-connector-line" />
          <span>
            契约传递：读取{' '}
            <code className="coco-v2-bt-mono-pill">
              {step.inputArtifacts.length > 0 ? step.inputArtifacts.join(' + ') : '隔离工作区'}
            </code>{' '}
            · 上下文清零
          </span>
        </div>
      ) : null}

      <div
        className="coco-v2-bt-step-card"
        data-status={status}
        data-tl-anchor={`bt-step-${step.id}`}
      >
        <div className="coco-v2-bt-step-head">
          <div className="coco-v2-bt-step-title-group">
            <span className="coco-v2-bt-step-index" data-status={status}>
              {status === 'done' ? <Check size={12} strokeWidth={2.4} /> : index + 1}
            </span>
            <span className="coco-v2-bt-step-name">{step.name}</span>

            {step.kind === 'agent' ? (
              <span
                className="coco-v2-bt-badge"
                data-tone={step.permission === 'workspace-write' ? 'write' : 'neutral'}
              >
                {step.permission === 'workspace-write' ? 'AI 隔离写码' : 'AI 只读分析'}
              </span>
            ) : step.kind === 'shell' ? (
              <span className="coco-v2-bt-badge" data-tone="ok">
                Shell 零 Token 门禁
              </span>
            ) : (
              <span className="coco-v2-bt-badge" data-tone="warn">
                人工 Diff 审批门
              </span>
            )}

            {selectedModel ? (
              <span
                className="coco-v2-bt-badge"
                data-tone={selectedModel.channel === 'api-token' ? 'api' : 'neutral'}
              >
                {selectedModel.channel === 'api-token' ? 'API 令牌' : '本机 CLI'}
              </span>
            ) : null}

            {durationLabel ? (
              <span className="coco-v2-bt-step-duration">
                {durationLabel}
                {execution && execution.attempt > 1 ? `（第 ${execution.attempt} 次）` : ''}
              </span>
            ) : status === 'awaiting' ? (
              <span className="coco-v2-bt-step-duration">等待你的确认</span>
            ) : status === 'skipped' ? (
              <span className="coco-v2-bt-step-duration">已跳过</span>
            ) : null}
          </div>

          <div className="coco-v2-bt-step-controls">
            {step.kind === 'agent' ? (
              <select
                className="coco-v2-bt-model-select"
                aria-label={`${step.name} 执行模型`}
                value={modelReady ? step.modelId : ''}
                disabled={disabled}
                onChange={(event) => onChangeModel(step.id, event.target.value)}
              >
                {!modelReady ? <option value="">请选择本机可用模型…</option> : null}
                {cliModels.length > 0 ? (
                  <optgroup label="本机已安装 CLI（无头单次运行）">
                    {cliModels.map((item) => (
                      <option key={item.id} value={item.id} disabled={!item.available}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {apiModels.length > 0 ? (
                  <optgroup label="用户自定义 API 令牌（DPAPI 加密 · 全流程可用）">
                    {apiModels.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {webModels.length > 0 ? (
                  <optgroup label="2026 防封红线禁用（仅内置浏览器人工访问）">
                    {webModels.map((item) => (
                      <option key={item.id} value={item.id} disabled>
                        {item.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            ) : null}

            {canDelete ? (
              <button
                type="button"
                className="coco-v2-icon-btn coco-v2-bt-step-del"
                aria-label={`移除步骤 ${step.name}`}
                disabled={disabled}
                onClick={() => onDelete(step.id)}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="coco-v2-bt-step-body">
          <div className="coco-v2-bt-step-desc">{step.description}</div>

          {step.kind === 'shell' ? (
            <>
              <input
                type="text"
                className="coco-v2-bt-shell-input"
                aria-label={`${step.name} 门禁命令`}
                disabled={disabled}
                placeholder="留空则默认跳过；可填 npm test / pytest / cargo test 或任意 PowerShell 命令"
                value={step.command ?? ''}
                onChange={(event) => onChangeCommand(step.id, event.target.value)}
              />
              <div className="coco-v2-bt-retry-note">
                <RotateCcw size={12} />
                <span>
                  自动修复回路：门禁非 0 退出时，仅截取报错尾段回退上一写码步修复（硬上限{' '}
                  {step.maxRetries ?? 2} 次，绝不死循环）
                </span>
              </div>
            </>
          ) : null}

          {execution?.errorMessage ? (
            <div className="coco-v2-bt-step-error">{execution.errorMessage}</div>
          ) : null}

          <div className="coco-v2-bt-step-meta">
            <span>
              产物契约：<code className="coco-v2-bt-mono-pill">{step.outputArtifact}</code>
            </span>
            {selectedModel ? <span>通道：{selectedModel.modeNote}</span> : null}
            {step.timeoutSec > 0 ? <span>超时熔断：{step.timeoutSec}s</span> : null}
          </div>
        </div>
      </div>
    </div>
  )
}
