import React from 'react'
import { AlertTriangle, Copy, ShieldCheck, Sparkles, X } from 'lucide-react'
import {
  countUrgentFindings,
  getModelEngineFamily,
  normalizeReviewEngineFamily
} from '../../../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewFocus,
  CrossModelReviewGuardMode
} from '../../../../shared/pipelines/cross-model-review-types'
import { CocoCrossModelReviewReport } from './CocoCrossModelReviewReport'
import type { useCocoCrossModelReview } from './use-coco-cross-model-review'

const GUARD_MODE_OPTIONS: readonly {
  id: CrossModelReviewGuardMode
  label: string
  desc: string
}[] = [
  {
    id: 'manual',
    label: '手动点审',
    desc: '仅在点击消息行或顶栏按钮时启动评审（0 后台开销）。'
  },
  {
    id: 'smart-guard',
    label: '智能护航',
    desc: '改代码/长方案自动后台评审，通过静默绿勾，遇 P0/P1 保留建议，由你决定是否追加。'
  },
  {
    id: 'auto-repair',
    label: '全自动托管',
    desc: '改代码/长方案自动异模型评审，遇 P0/P1 自动打回主模型修补（每问硬限 1 轮，防死循环）。'
  }
]

const FOCUS_OPTIONS: readonly { id: CrossModelReviewFocus; label: string }[] = [
  { id: 'code-defects', label: '代码缺陷' },
  { id: 'architecture', label: '架构风险' },
  { id: 'fact-check', label: '事实核验' }
]

export function CocoCrossModelReviewDrawer(props: {
  authorAgentId: string
  authorAgentName: string
  review: ReturnType<typeof useCocoCrossModelReview>
  onClose: () => void
}): React.JSX.Element {
  const { authorAgentId, authorAgentName, review, onClose } = props
  const {
    guardMode,
    updateGuardMode,
    targetMode,
    setTargetMode,
    targetPayload,
    customSnippet,
    setCustomSnippet,
    focus,
    setFocus,
    includeGitDiff,
    setIncludeGitDiff,
    reviewerSelection,
    catalogLoaded,
    setPreferredReviewerId,
    activeRecord,
    elapsedSec,
    startError,
    autoRepairTriggeredId,
    startReview,
    cancelReview,
    applyDraftToComposer,
    copyReport,
    openModelSettings
  } = review

  const authorFamily = normalizeReviewEngineFamily(authorAgentId)
  const activeGuardMeta =
    GUARD_MODE_OPTIONS.find((item) => item.id === guardMode) ?? GUARD_MODE_OPTIONS[1]
  const isSingleEngine = catalogLoaded && reviewerSelection.distinctEngineCount < 2
  const isRunning = review.preparing || activeRecord?.status === 'running'
  const urgentCount = activeRecord ? countUrgentFindings(activeRecord) : 0

  return (
    <aside className="coco-v2-review-drawer" aria-label="单聊跨模型评审抽屉">
      <div className="coco-v2-review-head">
        <div className="coco-v2-review-title-row">
          <ShieldCheck size={15} />
          <span>单聊跨模型评审</span>
          <span className="coco-v2-review-guard-pill">只读护栏 · 禁改盘</span>
        </div>
        <button
          type="button"
          className="coco-v2-icon-btn"
          aria-label="关闭评审抽屉"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      <div className="coco-v2-review-scroll">
        <section className="coco-v2-review-card">
          <div className="coco-v2-review-card-head">
            <span>自动把关模式（0 Token 本地触发）</span>
          </div>
          <div className="coco-v2-review-seg cols-3" role="tablist" aria-label="自动把关模式">
            {GUARD_MODE_OPTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={guardMode === item.id}
                className="coco-v2-review-seg-btn"
                data-active={guardMode === item.id ? 'true' : 'false'}
                onClick={() => updateGuardMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="coco-v2-review-muted">{activeGuardMeta.desc}</p>
        </section>

        <div className="coco-v2-review-mode-row">
          <div className="coco-v2-review-seg cols-2" role="tablist" aria-label="评审对象来源">
            <button
              type="button"
              role="tab"
              aria-selected={targetMode === 'message'}
              className="coco-v2-review-seg-btn"
              data-active={targetMode === 'message' ? 'true' : 'false'}
              onClick={() => setTargetMode('message')}
            >
              单条回复
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={targetMode === 'workspace-diff'}
              className="coco-v2-review-seg-btn"
              data-active={targetMode === 'workspace-diff' ? 'true' : 'false'}
              onClick={() => setTargetMode('workspace-diff')}
            >
              工作区 Diff / PTY
            </button>
          </div>
        </div>

        {targetMode === 'message' ? (
          <section className="coco-v2-review-card">
            <div className="coco-v2-review-card-head">
              <span>被审对象 · {authorAgentName}</span>
              <span className="coco-v2-review-meta">自动配对用户原问</span>
            </div>
            {targetPayload ? (
              <>
                {targetPayload.userPrompt ? (
                  <p className="coco-v2-review-preview-line">
                    <strong>原问：</strong>
                    {targetPayload.userPrompt.slice(0, 110)}
                    {targetPayload.userPrompt.length > 110 ? '…' : ''}
                  </p>
                ) : null}
                <p className="coco-v2-review-preview-line">
                  <strong>答复：</strong>
                  {targetPayload.assistantMarkdown.slice(0, 160)}
                  {targetPayload.assistantMarkdown.length > 160 ? '…' : ''}
                </p>
              </>
            ) : (
              <p className="coco-v2-review-muted">
                点击任意助手消息下方的护盾图标即可精准评审该条回复；或在上方切换为「工作区 Diff /
                PTY」直接审当前分支改动。
              </p>
            )}
          </section>
        ) : (
          <section className="coco-v2-review-card">
            <div className="coco-v2-review-card-head">
              <span>PTY 终端 / 工作区只读改动</span>
              <span className="coco-v2-review-meta">git diff 上限 8K</span>
            </div>
            <p className="coco-v2-review-muted">
              自动只读抓取当前工作区 git diff；若在终端外有待审片段，也可直接粘贴在下方：
            </p>
            <textarea
              className="coco-v2-review-textarea"
              rows={3}
              value={customSnippet}
              onChange={(e) => setCustomSnippet(e.target.value)}
              placeholder="可选：粘贴终端输出、代码片段或评审关注点…"
            />
          </section>
        )}

        {isSingleEngine || reviewerSelection.sameEngineFallback ? (
          <section className="coco-v2-review-warn-banner">
            <div className="coco-v2-review-warn-title">
              <AlertTriangle size={14} />
              <span>
                {reviewerSelection.candidates.length === 0
                  ? '暂未检测到可用评委引擎'
                  : '自动评审已暂停 · 可手动复核'}
              </span>
            </div>
            <p className="coco-v2-review-warn-desc">
              {reviewerSelection.candidates.length === 0
                ? '当前干净 Windows 环境尚未安装 CLI 或配置官方 API Key。请前往设置页完成任一引擎配置。'
                : '当前仅检测到 1 个可用引擎（或所选评委与主对话同源），自动护航/托管已暂停以防双倍耗额。你仍可手动启动独立冷启动「红队自审」，或配置第 2 个模型解锁跨模型自动把关。'}
            </p>
            <button type="button" className="coco-v2-pill-btn" onClick={openModelSettings}>
              去配置第 2 个模型 ›
            </button>
          </section>
        ) : null}

        {autoRepairTriggeredId && activeRecord?.reviewId === autoRepairTriggeredId ? (
          <section className="coco-v2-review-auto-banner">
            <div className="coco-v2-review-auto-title">
              <Sparkles size={13} />
              <span>
                {review.repairReply
                  ? '已收到修补回复 · 待验证'
                  : review.repairWorking
                    ? '修补中 · 1/1'
                    : '修补请求已提交 · 尚未验证'}
              </span>
            </div>
            <p className="coco-v2-review-auto-desc">
              检出 {urgentCount} 项 P0/P1
              缺陷后已自动回发主会话修补；按防死循环红线，本轮修补回复不再触发二次自动评审。
            </p>
          </section>
        ) : null}

        <section className="coco-v2-review-card">
          <div className="coco-v2-review-field">
            <label className="coco-v2-review-label" htmlFor="coco-cross-reviewer-select">
              评委模型
            </label>
            <select
              id="coco-cross-reviewer-select"
              className="coco-v2-review-select"
              value={reviewerSelection.selected?.id ?? ''}
              disabled={isRunning || reviewerSelection.candidates.length === 0}
              onChange={(e) => setPreferredReviewerId(e.target.value)}
            >
              {reviewerSelection.candidates.length === 0 ? (
                <option value="">暂无可用 CLI 或 API Key</option>
              ) : (
                reviewerSelection.candidates.map((model) => {
                  const same = Boolean(authorFamily) && getModelEngineFamily(model) === authorFamily
                  const transport =
                    model.channel === 'api-token'
                      ? '官方 API'
                      : model.cliProtocol === 'acp'
                        ? 'ACP 只读'
                        : 'CLI 无头'
                  return (
                    <option key={model.id} value={model.id}>
                      {model.label}（{transport} · {same ? '同源红队' : '异模型推荐'}）
                    </option>
                  )
                })
              )}
            </select>
          </div>

          <div className="coco-v2-review-field">
            <span className="coco-v2-review-label">评审视角</span>
            <div className="coco-v2-review-focus-row">
              {FOCUS_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={isRunning}
                  className="coco-v2-review-focus-btn"
                  data-active={focus === item.id ? 'true' : 'false'}
                  onClick={() => setFocus(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {targetMode === 'message' ? (
            <label className="coco-v2-review-checkbox">
              <input
                type="checkbox"
                checked={includeGitDiff}
                disabled={isRunning}
                onChange={(e) => setIncludeGitDiff(e.target.checked)}
              />
              <span>附带当前工作区只读 git diff 摘要（上限 8K）</span>
            </label>
          ) : null}

          {startError ? <div className="coco-v2-review-error">{startError}</div> : null}

          {isRunning ? (
            <button
              type="button"
              className="coco-v2-review-cancel-btn"
              onClick={() => void cancelReview()}
            >
              {review.preparing && !activeRecord
                ? '准备中 · 取消评审'
                : `取消评审 · ${elapsedSec}s`}
            </button>
          ) : (
            <button
              type="button"
              className="coco-v2-review-start-btn"
              disabled={
                reviewerSelection.candidates.length === 0 ||
                (targetMode === 'message' && !targetPayload)
              }
              onClick={() => void startReview({ triggeredAutomatically: false })}
            >
              {reviewerSelection.sameEngineFallback
                ? '手动启动独立红队自审'
                : '立即执行只读跨模型评审'}
            </button>
          )}
        </section>

        <CocoCrossModelReviewReport
          record={activeRecord}
          guardMode={guardMode}
          isSingleEngine={isSingleEngine}
          onUpgradeAuto={() => updateGuardMode('auto-repair')}
        />
      </div>

      {activeRecord?.status === 'done' ? (
        <div className="coco-v2-review-footer">
          <button type="button" className="coco-v2-review-start-btn" onClick={applyDraftToComposer}>
            追加建议到草稿
          </button>
          <button type="button" className="coco-v2-pill-btn" onClick={copyReport}>
            <Copy size={13} />
            <span>复制评审</span>
          </button>
        </div>
      ) : null}
    </aside>
  )
}
