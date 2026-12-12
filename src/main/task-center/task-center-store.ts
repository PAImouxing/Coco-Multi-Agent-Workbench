import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import {
  areVersionStampsEqual,
  canManuallyLinkCandidate,
  hasComparableVersionFingerprint,
  normalizeProjectIsolationKey,
  sanitizeTaskSummaryText
} from '../../shared/task-center/task-center-derivation'
import type {
  TaskCenterListItem,
  TaskCenterListResponse,
  TaskManualLinkRequest,
  TaskManualUnlinkRequest,
  TaskRecord,
  TaskRecordEventInput,
  TaskVersionStamp
} from '../../shared/task-center/task-center-types'
import {
  readWorkspaceVersionStampReadOnly,
  type WorkspaceVersionStampReader
} from './task-center-git-stamp'
import {
  createShortTaskId,
  nextVersionLabel,
  readTaskCenterStoreFile,
  sanitizeEvidenceItem,
  writeTaskCenterStoreFileAtomic
} from './task-center-store-io'

const MAX_STORED_TASKS = 80
const MAX_EVIDENCE_PER_TASK = 60
const INDEX_FILENAME = 'coco-task-center-index.json'

export type TaskCenterStoreOptions = {
  filePath?: string
  stampReader?: WorkspaceVersionStampReader
}

export class TaskCenterStore {
  private readonly customFilePath?: string
  private readonly stampReader: WorkspaceVersionStampReader
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(options: TaskCenterStoreOptions = {}) {
    this.customFilePath = options.filePath
    this.stampReader = options.stampReader ?? readWorkspaceVersionStampReadOnly
  }

  private resolveStorePath(): string {
    return this.customFilePath ?? join(app.getPath('userData'), INDEX_FILENAME)
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task)
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  /** Purely read-only query; never triggers model calls, reviews, reruns, or schedulers. */
  async listSnapshot(options?: { checkLiveVersions?: boolean }): Promise<TaskCenterListResponse> {
    const store = await readTaskCenterStoreFile(this.resolveStorePath())
    const sorted = [...store.tasks].sort((a, b) => b.updatedAt - a.updatedAt)
    const shouldCheckLive = options?.checkLiveVersions !== false

    const liveByWorkDir = new Map<string, Promise<TaskVersionStamp | null>>()
    const getLiveVersion = (workDir: string): Promise<TaskVersionStamp | null> => {
      if (!shouldCheckLive || !workDir.trim()) {
        return Promise.resolve(null)
      }
      const key = normalizeProjectIsolationKey('', workDir)
      const cached = liveByWorkDir.get(key)
      if (cached) {
        return cached
      }
      const pending = this.stampReader(workDir).catch(() => null)
      liveByWorkDir.set(key, pending)
      return pending
    }

    const items: TaskCenterListItem[] = await Promise.all(
      sorted.map(async (task) => ({ task, liveVersion: await getLiveVersion(task.workDir) }))
    )

    return { items, checkedAt: Date.now() }
  }

  async recordEvent(input: TaskRecordEventInput): Promise<TaskRecord> {
    const capturedStamp =
      input.evidence.versionStamp !== undefined
        ? input.evidence.versionStamp
        : input.captureWorkspaceStamp !== false && input.workDir.trim()
          ? await this.stampReader(input.workDir).catch(() => null)
          : null

    return this.enqueueWrite(async () => {
      const filePath = this.resolveStorePath()
      const store = await readTaskCenterStoreFile(filePath)
      const projectId = normalizeProjectIsolationKey(input.projectId, input.workDir)
      const workspaceId =
        input.workspaceId.trim() || normalizeProjectIsolationKey('', input.workDir)
      const now = input.evidence.createdAt ?? Date.now()

      let target =
        (input.taskId
          ? store.tasks.find((t) => t.id === input.taskId && t.projectId === projectId)
          : undefined) ??
        (input.sessionId
          ? store.tasks.find(
              (t) =>
                t.projectId === projectId &&
                t.workspaceId === workspaceId &&
                t.sessionId === input.sessionId
            )
          : undefined)

      if (!target) {
        target = {
          id: input.taskId?.trim() || createShortTaskId(),
          projectId,
          projectName: sanitizeTaskSummaryText(input.projectName, 80) || '未命名项目',
          workspaceId,
          workspaceName: sanitizeTaskSummaryText(input.workspaceName, 64) || '默认工作区',
          workDir: input.workDir.trim(),
          branch: sanitizeTaskSummaryText(input.branch, 64) || 'main',
          title: sanitizeTaskSummaryText(input.title, 100) || '未命名任务',
          sessionId: input.sessionId,
          createdAt: now,
          updatedAt: now,
          currentVersion: null,
          evidence: []
        }
        store.tasks.unshift(target)
      }

      let resolvedStamp: TaskVersionStamp | null = null
      let resolvedLabel: string | null = input.evidence.versionLabel ?? null

      if (hasComparableVersionFingerprint(capturedStamp)) {
        if (areVersionStampsEqual(capturedStamp, target.currentVersion)) {
          resolvedLabel = target.currentVersion?.versionLabel ?? 'v1'
          resolvedStamp = { ...capturedStamp, versionLabel: resolvedLabel }
        } else {
          resolvedLabel = nextVersionLabel(target.currentVersion)
          resolvedStamp = { ...capturedStamp, versionLabel: resolvedLabel }
          target.currentVersion = resolvedStamp
        }
      }

      const evidenceItem = sanitizeEvidenceItem({
        ...input.evidence,
        id: input.evidence.id?.trim() || randomUUID(),
        createdAt: now,
        versionLabel: resolvedLabel,
        versionStamp: resolvedStamp
      })

      const dedupIndex = target.evidence.findIndex((item) => item.id === evidenceItem.id)
      if (dedupIndex !== -1) {
        target.evidence[dedupIndex] = evidenceItem
      } else {
        target.evidence.push(evidenceItem)
      }
      if (target.evidence.length > MAX_EVIDENCE_PER_TASK) {
        target.evidence = target.evidence.slice(-MAX_EVIDENCE_PER_TASK)
      }

      target.updatedAt = Math.max(target.updatedAt, now)
      if (input.branch.trim()) {
        target.branch = sanitizeTaskSummaryText(input.branch, 64)
      }
      if (input.workDir.trim() && !target.workDir) {
        target.workDir = input.workDir.trim()
      }

      store.tasks = store.tasks.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_STORED_TASKS)

      await writeTaskCenterStoreFileAtomic(filePath, store)
      return target
    })
  }

  async linkSessionManually(request: TaskManualLinkRequest): Promise<TaskRecord> {
    return this.enqueueWrite(async () => {
      const filePath = this.resolveStorePath()
      const store = await readTaskCenterStoreFile(filePath)
      const candidateProjectId = normalizeProjectIsolationKey(
        request.candidate.projectId,
        request.candidate.workDir
      )
      const now = Date.now()

      let target: TaskRecord | undefined
      if (request.taskId) {
        target = store.tasks.find((t) => t.id === request.taskId)
        if (!target) {
          throw new Error('未找到目标任务记录')
        }
        if (!canManuallyLinkCandidate(target, { projectId: candidateProjectId })) {
          throw new Error('仅允许关联同一项目中的历史记录，已阻止跨项目合并')
        }
      } else {
        target = {
          id: createShortTaskId(),
          projectId: candidateProjectId,
          projectName: sanitizeTaskSummaryText(request.candidate.projectName, 80) || '未命名项目',
          workspaceId:
            request.candidate.workspaceId.trim() ||
            normalizeProjectIsolationKey('', request.candidate.workDir),
          workspaceName:
            sanitizeTaskSummaryText(request.candidate.workspaceName, 64) || '默认工作区',
          workDir: request.candidate.workDir.trim(),
          branch: sanitizeTaskSummaryText(request.candidate.branch ?? 'main', 64) || 'main',
          title:
            sanitizeTaskSummaryText(request.taskTitle || request.candidate.title, 100) ||
            '已关联历史任务',
          sessionId: request.candidate.sessionId,
          createdAt: now,
          updatedAt: now,
          currentVersion: null,
          evidence: []
        }
        store.tasks.unshift(target)
      }

      const linkItem = sanitizeEvidenceItem({
        id: `manual-link:${request.candidate.sessionId}`,
        kind: 'chat',
        createdAt: request.candidate.updatedAt || now,
        title: '已关联历史回复',
        detail: `${request.candidate.agentName || '代理'} · ${request.candidate.title}`,
        refId: `S-${request.candidate.sessionId.slice(0, 8)}`,
        versionLabel: '未知',
        versionStamp: null,
        summaryLines: [
          `手动关联 · 来源工作区 ${request.candidate.workspaceName || '默认工作区'}`,
          '仅建立只读引用，保留原会话内容。',
          '没有可核对的代码版本快照。'
        ],
        sourceSessionId: request.candidate.sessionId,
        manuallyLinked: true
      })

      target.sessionId = request.candidate.sessionId
      target.evidence = [
        ...target.evidence.filter((item) => item.id !== linkItem.id),
        linkItem
      ].slice(-MAX_EVIDENCE_PER_TASK)
      target.updatedAt = now

      store.tasks = store.tasks.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_STORED_TASKS)

      await writeTaskCenterStoreFileAtomic(filePath, store)
      return target
    })
  }

  async unlinkSessionManually(request: TaskManualUnlinkRequest): Promise<TaskRecord | null> {
    return this.enqueueWrite(async () => {
      const filePath = this.resolveStorePath()
      const store = await readTaskCenterStoreFile(filePath)
      const target = store.tasks.find((t) => t.id === request.taskId)
      if (!target) {
        return null
      }

      const removedSessionIds = new Set<string>()
      target.evidence = target.evidence.filter((item) => {
        const shouldRemove = request.evidenceId
          ? item.id === request.evidenceId && item.manuallyLinked === true
          : item.manuallyLinked === true
        if (shouldRemove && item.sourceSessionId) {
          removedSessionIds.add(item.sourceSessionId)
        }
        return !shouldRemove
      })

      if (target.sessionId && removedSessionIds.has(target.sessionId)) {
        target.sessionId = undefined
      }
      target.updatedAt = Date.now()

      await writeTaskCenterStoreFileAtomic(filePath, store)
      return target
    })
  }
}

let singletonTaskCenterStore: TaskCenterStore | null = null

export function getTaskCenterStore(): TaskCenterStore {
  if (!singletonTaskCenterStore) {
    singletonTaskCenterStore = new TaskCenterStore()
  }
  return singletonTaskCenterStore
}
