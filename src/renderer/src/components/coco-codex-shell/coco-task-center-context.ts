import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { useAppStore } from '@/store/index'
import { normalizeProjectIsolationKey } from '../../../../shared/task-center/task-center-derivation'
import type {
  TaskLinkCandidate,
  TaskRecordEventInput
} from '../../../../shared/task-center/task-center-types'
import { formatCocoProjectDisplayName } from './coco-codex-shell-persistence'
import type { CocoAgentEntry, CocoRecentSession } from './coco-codex-shell-types'

export type ResolvedTaskProjectContext = {
  projectId: string
  projectName: string
  workspaceId: string
  workspaceName: string
  workDir: string
  branch: string
}

export function resolveTaskProjectContext(
  worktreeId: string | undefined,
  fallbackWorkDir: string,
  fallbackBranch?: string
): ResolvedTaskProjectContext {
  const state = useAppStore.getState()
  const worktreesByRepo = selectWorktreesByRepo(state)

  if (worktreeId) {
    for (const repo of state.repos) {
      const matched = (worktreesByRepo[repo.id] ?? []).find((wt) => wt.id === worktreeId)
      if (matched) {
        return {
          projectId: normalizeProjectIsolationKey(repo.id, repo.path || matched.path),
          projectName: formatCocoProjectDisplayName(repo.displayName || repo.path),
          workspaceId: matched.id,
          workspaceName: matched.branch || matched.id.slice(0, 8),
          workDir: matched.path || fallbackWorkDir,
          branch: fallbackBranch || matched.branch || 'main'
        }
      }
    }
  }

  const normalizedFallback = normalizeProjectIsolationKey('', fallbackWorkDir)
  return {
    projectId: normalizedFallback,
    projectName: formatCocoProjectDisplayName(fallbackWorkDir) || '当前工作区',
    workspaceId: worktreeId || normalizedFallback,
    workspaceName: fallbackBranch || '默认工作区',
    workDir: fallbackWorkDir,
    branch: fallbackBranch || 'main'
  }
}

export function buildSameProjectLinkCandidates(params: {
  targetProjectId: string
  sessions: readonly CocoRecentSession[]
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  linkedSessionIds: ReadonlySet<string>
}): TaskLinkCandidate[] {
  const { targetProjectId, sessions, agentMap, linkedSessionIds } = params
  const candidates: TaskLinkCandidate[] = []

  for (const session of sessions) {
    if (session.archived || linkedSessionIds.has(session.id) || !session.worktreeId) {
      continue
    }
    const ctx = resolveTaskProjectContext(session.worktreeId, '', session.branch)
    if (targetProjectId && ctx.projectId !== targetProjectId) {
      continue
    }
    candidates.push({
      projectId: ctx.projectId,
      projectName: ctx.projectName,
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      workDir: ctx.workDir,
      branch: ctx.branch,
      sessionId: session.id,
      title: session.title || '未命名会话',
      agentName: agentMap.get(session.agentId)?.name || session.agentId,
      updatedAt: session.updatedAt
    })
  }

  return candidates.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function recordSessionTaskEvidence(params: {
  worktreeId: string | undefined
  workDir: string
  sessionKey: string
  sessionTitle?: string
  branch?: string
  evidence: TaskRecordEventInput['evidence']
  captureWorkspaceStamp?: boolean
}): void {
  if (!params.workDir || !params.worktreeId) {
    return
  }
  const ctx = resolveTaskProjectContext(params.worktreeId, params.workDir, params.branch)
  void window.api?.pipelines
    ?.recordTaskEvidence?.({
      projectId: ctx.projectId,
      projectName: ctx.projectName,
      workspaceId: ctx.workspaceId,
      workspaceName: ctx.workspaceName,
      workDir: ctx.workDir,
      branch: ctx.branch,
      title: params.sessionTitle || '单聊任务',
      sessionId: params.sessionKey,
      evidence: params.evidence,
      captureWorkspaceStamp: params.captureWorkspaceStamp
    })
    .catch(() => {})
}
