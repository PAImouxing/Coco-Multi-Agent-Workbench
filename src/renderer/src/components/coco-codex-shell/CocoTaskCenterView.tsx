import React, { useMemo, useRef } from 'react'
import { ArrowLeft, ChevronRight, Clock, Folder, RefreshCw } from 'lucide-react'
import {
  TASK_EVIDENCE_KIND_LABELS,
  normalizeProjectIsolationKey
} from '../../../../shared/task-center/task-center-derivation'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  buildBuiltinCocoAgentEntry,
  listSupportedBuiltinTuiAgents,
  useCocoCodexShellStore
} from './coco-codex-shell-store'
import { buildSameProjectLinkCandidates } from './coco-task-center-context'
import {
  CocoTaskCenterDetailDrawer,
  CocoTaskCenterExportBox,
  formatTaskClockTime,
  renderTaskEvidenceIcon
} from './CocoTaskCenterDetailDrawer'
import { CocoTaskCenterLinkBox } from './CocoTaskCenterLinkBox'
import { CocoTimelineInspectorShell } from './CocoTimelineInspectorShell'
import { useCocoTaskCenter, type TaskCenterRecordTab } from './use-coco-task-center'
import {
  useCocoTaskCenterAudit,
  type TaskCenterSourceNavTarget
} from './use-coco-task-center-audit'

export type { TaskCenterSourceNavTarget }

const TASK_RECORD_TABS: readonly [TaskCenterRecordTab, string][] = [
  ['all', '执行记录'],
  ['changes', '文件变更'],
  ['proof', '检查记录']
]

function resolveActiveRepoProjectId(
  repos: readonly { id: string; path: string }[],
  worktreesByRepo: Record<string, readonly { id: string }[] | undefined>,
  activeWorktreeId: string | null
): string {
  if (activeWorktreeId) {
    for (const repo of repos) {
      if ((worktreesByRepo[repo.id] ?? []).some((wt) => wt.id === activeWorktreeId)) {
        return normalizeProjectIsolationKey(repo.id, repo.path)
      }
    }
  }
  return repos[0] ? normalizeProjectIsolationKey(repos[0].id, repos[0].path) : ''
}

export function CocoTaskCenterView(props: {
  sidebarCollapsed?: boolean
  onBackToChat: () => void
  onNavigateSource?: (target: TaskCenterSourceNavTarget) => void
}): React.JSX.Element {
  const { sidebarCollapsed = false, onBackToChat, onNavigateSource } = props
  const tc = useCocoTaskCenter()
  const sheetRef = useRef<HTMLElement | null>(null)

  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)

  const agentMap = useMemo(() => {
    const builtins = listSupportedBuiltinTuiAgents().map((id) => buildBuiltinCocoAgentEntry(id))
    return new Map([...builtins, ...customAgents].map((a) => [a.id, a]))
  }, [customAgents])

  const linkedSessionIds = useMemo(() => {
    const ids = new Set<string>()
    for (const entry of tc.entries) {
      if (entry.task.sessionId) {
        ids.add(entry.task.sessionId)
      }
      for (const ev of entry.task.evidence) {
        if (ev.sourceSessionId) {
          ids.add(ev.sourceSessionId)
        }
      }
    }
    return ids
  }, [tc.entries])

  const activeRepoProjectId = resolveActiveRepoProjectId(repos, worktreesByRepo, activeWorktreeId)

  const linkTargetProjectId = tc.activeEntry?.task.projectId || activeRepoProjectId

  const linkCandidates = useMemo(
    () =>
      buildSameProjectLinkCandidates({
        targetProjectId: linkTargetProjectId,
        sessions: recentSessions,
        agentMap,
        linkedSessionIds
      }),
    [linkTargetProjectId, recentSessions, agentMap, linkedSessionIds]
  )

  const activeEntry = tc.activeEntry
  const audit = useCocoTaskCenterAudit({
    activeEntry,
    recordTab: tc.recordTab,
    setRecordTab: tc.setRecordTab,
    focusedRecordId: tc.focusedRecordId,
    setFocusedRecordId: tc.setFocusedRecordId,
    recentSessions,
    sheetRef,
    onNavigateSource
  })

  const hasManualLinkOnActive = Boolean(
    activeEntry?.task.evidence.some((ev) => ev.manuallyLinked === true)
  )

  return (
    <div data-ct="root" data-collapsed={sidebarCollapsed ? 'true' : 'false'}>
      {!sidebarCollapsed ? (
        <aside data-ct="list" aria-label="任务列表">
          <div data-ct="list-header">
            <h2 data-ct="list-title">任务中心</h2>
            <button
              type="button"
              data-ct="icon-btn"
              title="只读刷新索引与版本指纹（不触发模型或调度）"
              aria-label="只读刷新"
              disabled={tc.refreshing}
              onClick={tc.refreshReadOnly}
            >
              <RefreshCw size={14} strokeWidth={1.8} />
            </button>
          </div>

          <div data-ct="switch" role="group" aria-label="任务筛选">
            <button
              type="button"
              data-ct="switch-btn"
              aria-pressed={tc.filterMode === 'all'}
              onClick={() => tc.setFilterMode('all')}
            >
              全部
            </button>
            <button
              type="button"
              data-ct="switch-btn"
              aria-pressed={tc.filterMode === 'open'}
              onClick={() => tc.setFilterMode('open')}
            >
              待处理
            </button>
          </div>

          {tc.groupedProjects.length === 0 ? (
            <p data-ct="list-empty">
              {tc.loading
                ? '正在读取只读索引…'
                : tc.filterMode === 'open'
                  ? '当前没有待处理任务。'
                  : '暂无任务执行记录。'}
            </p>
          ) : (
            tc.groupedProjects.map((group) => (
              <div key={group.projectId} data-ct="project-group">
                <h3 data-ct="project-title">
                  <Folder size={14} strokeWidth={1.75} />
                  <span>{group.projectName}</span>
                </h3>
                {group.entries.map((entry) => (
                  <button
                    key={entry.task.id}
                    type="button"
                    data-ct="task-btn"
                    aria-pressed={activeEntry?.task.id === entry.task.id}
                    onClick={() => tc.selectTask(entry.task.id)}
                  >
                    <strong data-ct="task-name">{entry.task.title}</strong>
                    <span data-ct="task-sub">
                      <span>{entry.task.id}</span>
                      <em data-ct="status-dot" data-tone={entry.derived.statusTone}>
                        {entry.derived.statusLabel}
                      </em>
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}

          <small data-ct="list-foot">只读聚合 · 不触发模型与调度</small>
        </aside>
      ) : null}

      <div data-ct="split">
        <section ref={sheetRef} data-ct="sheet" aria-label="任务执行详情">
          <header data-ct="head">
            <div data-ct="crumb">
              {activeEntry ? (
                <>
                  <Folder size={15} strokeWidth={1.75} />
                  <span>{activeEntry.task.projectName}</span>
                  <span data-ct="sep">/</span>
                  <span>{activeEntry.task.branch}</span>
                  <span data-ct="sep">/</span>
                  <span>{activeEntry.task.id}</span>
                </>
              ) : (
                <>
                  <Folder size={15} strokeWidth={1.75} />
                  <span>任务中心</span>
                </>
              )}
            </div>
            <button type="button" data-ct="back-btn" onClick={onBackToChat}>
              <ArrowLeft size={14} strokeWidth={1.8} />
              <span>返回单聊</span>
            </button>
          </header>

          {tc.errorMessage ? (
            <div data-ct="error-banner" role="alert">
              {tc.errorMessage}
            </div>
          ) : null}

          {!activeEntry ? (
            <div data-ct="page">
              <div data-ct="top">
                <h1 data-ct="title">任务中心</h1>
                <em data-ct="status-pill" data-tone="muted">
                  只读就绪
                </em>
              </div>
              <p data-ct="summary">
                按项目、工作区与代码版本只读关联单聊、工作流、评审、修补与验证证据。打开或刷新不会触发模型、重跑或定时调度。
              </p>

              {linkCandidates.length > 0 ? (
                <CocoTaskCenterLinkBox
                  heading="手动关联同一项目中的历史会话"
                  description="以下仅列出当前项目的历史会话，同名项目或不同工作区不会自动合并。"
                  candidates={linkCandidates.slice(0, 5)}
                  previewCandidateId={tc.previewCandidateId}
                  onPreview={tc.setPreviewCandidateId}
                  onConfirm={(cand) => void tc.confirmManualLink(cand)}
                />
              ) : (
                <div data-ct="link-box">
                  <Clock size={20} strokeWidth={1.75} />
                  <strong>暂无可展示的任务证据</strong>
                  <p data-ct="empty-text">
                    在单聊完成回复、跨模型评审或工作流运行后，脱敏只读记录会自动按项目与工作区归档到此页面。
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div data-ct="page">
              <div data-ct="top">
                <h1 data-ct="title">{activeEntry.task.title}</h1>
                <em data-ct="status-pill" data-tone={activeEntry.derived.statusTone}>
                  {activeEntry.derived.statusLabel}
                </em>
              </div>
              <p data-ct="summary">{activeEntry.derived.summaryText}</p>
              <div data-ct="context">
                <span>当前版本 {activeEntry.derived.currentVersionLabel}</span>
                <span data-ct="sep">·</span>
                <span>工作区 {activeEntry.task.workspaceName}</span>
                {activeEntry.task.currentVersion?.gitHeadSha ? (
                  <>
                    <span data-ct="sep">·</span>
                    <span>基线 {activeEntry.task.currentVersion.gitHeadSha}</span>
                  </>
                ) : null}
              </div>

              {audit.showAuditExport && audit.redactedAuditMarkdown ? (
                <CocoTaskCenterExportBox
                  markdown={audit.redactedAuditMarkdown}
                  copied={audit.auditCopied}
                  onCopy={audit.handleCopyRedactedAudit}
                  onClose={() => audit.setShowAuditExport(false)}
                />
              ) : null}

              <div data-ct="tabs" role="tablist" aria-label="记录分类">
                {TASK_RECORD_TABS.map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    data-ct="tab-btn"
                    aria-selected={tc.recordTab === tabId}
                    aria-pressed={tc.recordTab === tabId}
                    onClick={() => tc.setRecordTab(tabId)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {audit.filteredTimeline.length > 0 ? (
                <div data-ct="timeline">
                  {audit.filteredTimeline.map(({ row, fullIndex }) => (
                    <button
                      key={row.id}
                      type="button"
                      data-ct="row"
                      data-tl-anchor={`ct-row-${fullIndex}`}
                      data-kind={row.kind}
                      data-stale={row.stale ? 'true' : 'false'}
                      aria-pressed={tc.focusedRecordId === row.id}
                      onClick={() => audit.handleSelectEvidenceRow(row.id)}
                    >
                      <time data-ct="row-time">{formatTaskClockTime(row.createdAt)}</time>
                      <i data-ct="row-icon">{renderTaskEvidenceIcon(row.kind)}</i>
                      <div data-ct="row-main">
                        <strong>{row.title}</strong>
                        <span>{row.detail}</span>
                      </div>
                      <small data-ct="row-meta">
                        {TASK_EVIDENCE_KIND_LABELS[row.kind]}
                        {row.versionLabel && row.versionLabel !== '—'
                          ? ` · ${row.versionLabel}`
                          : ''}
                      </small>
                      <ChevronRight size={14} strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
              ) : (
                <p data-ct="empty-text">当前筛选条件下暂无记录。</p>
              )}

              {hasManualLinkOnActive ? (
                <div data-ct="unlink-bar">
                  <button
                    type="button"
                    data-ct="action-btn"
                    onClick={() => void tc.unlinkManualLink(activeEntry.task.id)}
                  >
                    解除关联
                  </button>
                </div>
              ) : null}

              {activeEntry.derived.status === 'unlinked' && linkCandidates.length > 0 ? (
                <CocoTaskCenterLinkBox
                  heading="选择同一项目中的历史记录"
                  candidates={linkCandidates.slice(0, 3)}
                  previewCandidateId={tc.previewCandidateId}
                  taskId={activeEntry.task.id}
                  onPreview={tc.setPreviewCandidateId}
                  onConfirm={(cand, tid) => void tc.confirmManualLink(cand, tid)}
                />
              ) : null}
            </div>
          )}
        </section>

        <CocoTimelineInspectorShell
          graph={audit.auditGraph}
          tabs={audit.inspectorTabs}
          timelineTabKey="timeline"
          activeTab={audit.inspectorTab}
          onSelectTab={audit.handleSelectInspectorTab}
          selectedNodeId={audit.selectedTimelineNodeId}
          onJumpToAnchor={audit.handleJumpToAuditRow}
          onJumpLinkClick={audit.handleOpenDetailFromNode}
          emptyGraphHint={
            activeEntry?.derived.status === 'unlinked'
              ? '暂未关联任何执行证据。请在左侧核对同一项目的历史记录后再手动关联（绝不自动合并）。'
              : '暂无可展示的因果轨节点，完成评审、变更或验证后将自动汇聚。'
          }
          emptyFilterHint="当前筛选条件下暂无证据节点，切换「全部」查看完整因果轨。"
          ariaLabel="任务因果轨与来源详情边栏"
          tablistAriaLabel="任务中心右栏标签"
          renderExtraPane={() => (
            <CocoTaskCenterDetailDrawer
              task={activeEntry?.task ?? null}
              record={audit.focusedRecord}
              canNavigateSource={audit.sourceNavigationState.canNavigate}
              unavailableReason={audit.sourceNavigationState.unavailableReason}
              onNavigateSource={audit.handleNavigateSource}
              onCopyRedactedAudit={activeEntry ? audit.handleCopyRedactedAudit : undefined}
              auditCopied={audit.auditCopied}
              onClose={audit.handleCloseDetail}
              onUnlink={
                activeEntry && audit.focusedRecord?.manuallyLinked
                  ? (evidenceId) => void tc.unlinkManualLink(activeEntry.task.id, evidenceId)
                  : undefined
              }
            />
          )}
        />
      </div>
    </div>
  )
}
