import { runProcess } from '@orca/process-host'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrossModelReviewRecord } from '../../shared/pipelines/cross-model-review-types'
import type { PipelineRunRecord } from '../../shared/pipelines/pipeline-types'
import { deriveTaskView } from '../../shared/task-center/task-center-derivation'
import { readWorkspaceVersionStampReadOnly } from './task-center-git-stamp'
import {
  projectCrossModelReviewToTaskCenter,
  projectPipelineRunToTaskCenter
} from './task-center-projectors'
import { TaskCenterStore } from './task-center-store'

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

async function gitIn(dir: string, ...args: string[]): Promise<void> {
  const res = await runProcess({ program: 'git', args, cwd: dir, timeoutMs: 8000 })
  if (res.code !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr || res.stdout}`)
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
})

describe('TaskCenterStore & Git stamp (clean Windows + read-only guarantees)', () => {
  it('returns empty list cleanly when index file does not exist and degrades on non-git folder', async () => {
    const root = await createTempDir('coco-tc-empty-')
    const storePath = join(root, 'index.json')
    const store = new TaskCenterStore({ filePath: storePath })

    const snapshot = await store.listSnapshot({ checkLiveVersions: true })
    expect(snapshot.items).toEqual([])

    // Clean Windows non-git directory or missing path degrades to null without throwing.
    expect(await readWorkspaceVersionStampReadOnly(root)).toBeNull()
    expect(await readWorkspaceVersionStampReadOnly(join(root, 'does-not-exist'))).toBeNull()
  })

  it('detects dirty uncommitted edits as stale verification while excluding sensitive files', async () => {
    const repoDir = await createTempDir('coco-tc-git-')
    const storeDir = await createTempDir('coco-tc-store-')
    const store = new TaskCenterStore({ filePath: join(storeDir, 'index.json') })

    await gitIn(repoDir, 'init')
    await gitIn(repoDir, 'config', 'user.email', 'test@example.com')
    await gitIn(repoDir, 'config', 'user.name', 'Test User')
    await writeFile(join(repoDir, 'sidebar.css'), '.sidebar { width: 240px; }\n', 'utf8')
    await gitIn(repoDir, 'add', 'sidebar.css')
    await gitIn(repoDir, 'commit', '-m', 'init')

    const recorded = await store.recordEvent({
      projectId: 'repo-desk',
      projectName: 'Coco 桌面端',
      workspaceId: 'wt-1',
      workspaceName: 'desk-01',
      workDir: repoDir,
      branch: 'ui/sidebar',
      title: '调整侧栏宽度',
      sessionId: 'sess-1',
      evidence: {
        id: 'verify-1',
        kind: 'verify',
        title: '两项检查通过',
        detail: '单元测试、类型检查 · 退出码均为 0',
        refId: 'V-26',
        summaryLines: ['单元测试通过 退出码 0'],
        verificationPassed: true,
        verificationChecks: [{ name: '单元测试', passed: true, exitCode: 0 }]
      }
    })

    const freshList = await store.listSnapshot({ checkLiveVersions: true })
    expect(freshList.items).toHaveLength(1)
    expect(deriveTaskView(freshList.items[0].task, freshList.items[0].liveVersion).status).toBe(
      'verified'
    )

    // Uncommitted edit + sensitive .env file added after verification.
    await writeFile(join(repoDir, 'sidebar.css'), '.sidebar { width: 260px; }\n', 'utf8')
    await writeFile(
      join(repoDir, '.env'),
      `OPENAI_API_KEY=${['sk', 'secretvalue123456789'].join('-')}\n`,
      'utf8'
    )

    const afterEditList = await store.listSnapshot({ checkLiveVersions: true })
    const item = afterEditList.items[0]
    const view = deriveTaskView(item.task, item.liveVersion)
    expect(view.status).toBe('needs-reverify')
    expect(view.hasStaleVerification).toBe(true)
    expect(item.liveVersion?.excludedSensitiveCount).toBe(1)

    // Ensure sensitive filename/secret never persisted to index JSON.
    const rawIndex = await readFile(join(storeDir, 'index.json'), 'utf8')
    expect(rawIndex).not.toContain(['sk', 'secretvalue123456789'].join('-'))
    expect(rawIndex).not.toContain('.env')
    expect(recorded.id).toBe(item.task.id)
  })

  it('blocks cross-project manual link and supports same-project link/unlink cleanly', async () => {
    const storeDir = await createTempDir('coco-tc-link-')
    const stampReader = vi.fn(async () => null)
    const store = new TaskCenterStore({
      filePath: join(storeDir, 'index.json'),
      stampReader
    })

    const linked = await store.linkSessionManually({
      taskTitle: '恢复折叠状态',
      candidate: {
        projectId: 'repo-desktop',
        projectName: 'Coco 桌面端',
        workspaceId: 'desk-01',
        workspaceName: 'desk-01',
        workDir: 'D:\\Projects\\Desktop',
        branch: 'ui/fold',
        sessionId: 'S-52',
        title: '保存折叠偏好',
        agentName: 'Claude',
        updatedAt: 5000
      }
    })
    expect(linked.evidence).toHaveLength(1)
    expect(linked.evidence[0].manuallyLinked).toBe(true)

    // Cross-project link must be rejected.
    await expect(
      store.linkSessionManually({
        taskId: linked.id,
        candidate: {
          projectId: 'repo-docs',
          projectName: '文档站',
          workspaceId: 'docs-02',
          workspaceName: 'docs-02',
          workDir: 'D:\\Projects\\Docs',
          sessionId: 'S-99',
          title: '其他项目会话',
          agentName: 'Codex',
          updatedAt: 6000
        }
      })
    ).rejects.toThrow(/同一项目/)

    // Unlink removes manual reference without crashing.
    const unlinked = await store.unlinkSessionManually({ taskId: linked.id })
    expect(unlinked?.evidence).toEqual([])
    expect(unlinked?.sessionId).toBeUndefined()

    // Read-only refresh never triggers write or external actions.
    const beforeRaw = await readFile(join(storeDir, 'index.json'), 'utf8')
    await store.listSnapshot({ checkLiveVersions: false })
    const afterRaw = await readFile(join(storeDir, 'index.json'), 'utf8')
    expect(afterRaw).toBe(beforeRaw)
  })

  it('projects cross-model review and pipeline shell exit codes accurately without faking pass', async () => {
    const storeDir = await createTempDir('coco-tc-proj-')
    const store = new TaskCenterStore({
      filePath: join(storeDir, 'index.json'),
      stampReader: async () => ({
        versionLabel: 'v1',
        gitHeadSha: '1111aaaa',
        dirtyFingerprint: 'fp-1',
        changedFilesCount: 1,
        capturedAt: 2000
      })
    })

    const reviewRecord: CrossModelReviewRecord = {
      reviewId: 'rev-12345678',
      sessionKey: 'sess-a',
      workDir: 'D:\\Projects\\Alpha',
      targetMode: 'message',
      authorAgentId: 'codex',
      reviewerModelId: 'claude-sonnet',
      reviewerLabel: 'Claude Sonnet',
      reviewerTransport: 'cli',
      focus: 'code-defects',
      includeGitDiff: true,
      triggeredAutomatically: false,
      sameEngineFallback: false,
      status: 'done',
      verdict: 'changes-requested',
      summary: '发现 1 个高优先级问题',
      findings: [
        {
          severity: 'P1',
          title: '最小宽度未生效',
          detail: 'detail',
          suggestion: '补上 minWidth'
        }
      ],
      rawMarkdown: `SECRET ${['sk', 'shouldnotappear123456'].join('-')}`,
      truncatedSections: [],
      gitDiffIncluded: true,
      workspaceClean: false,
      workspaceMutationWarning: null,
      failureClass: null,
      errorMessage: null,
      startedAt: 1000,
      finishedAt: 1500,
      durationMs: 500,
      coverage: {
        scope: '本轮变更',
        included: ['Sidebar.tsx'],
        excluded: ['.env · 敏感路径']
      }
    }
    await projectCrossModelReviewToTaskCenter(reviewRecord, store)

    const failedRun: PipelineRunRecord = {
      id: 'run-fail1234',
      pipelineId: 'pipe-1',
      pipelineName: '侧栏适配',
      goal: '侧栏验证',
      status: 'failed',
      createdAt: 2000,
      updatedAt: 2500,
      finishedAt: 2500,
      totalExecutions: 2,
      activeStepIndex: 1,
      retryCountsByGateStep: {},
      retryNotice: null,
      rejectionFeedback: null,
      artifactsDir: '',
      isolation: {
        kind: 'git-worktree',
        sourceDir: 'D:\\Projects\\Beta',
        isolatedDir: 'D:\\Projects\\Beta-wt',
        branchName: 'ui/beta',
        cleanedUp: true
      },
      steps: [
        {
          stepId: 's1',
          name: '类型检查',
          kind: 'shell',
          permission: 'shell-gate',
          modelId: '',
          status: 'failed',
          attempt: 1,
          startedAt: 2100,
          finishedAt: 2400,
          durationMs: 300,
          exitCode: 1,
          outputArtifactPath: null,
          outputPreview: '',
          logTail: '',
          failureClass: 'gate_failed',
          errorMessage: 'type error'
        }
      ],
      diffs: [{ path: 'src/a.ts', status: 'modified', additions: 4, deletions: 1, patch: '' }],
      failureClass: 'gate_failed',
      errorMessage: 'gate failed'
    }
    await projectPipelineRunToTaskCenter(failedRun, store)

    const listed = await store.listSnapshot({ checkLiveVersions: false })
    expect(listed.items).toHaveLength(2)
    const alpha = listed.items.find((i) => i.task.workDir.includes('Alpha'))!
    const alphaReviewEv = alpha.task.evidence.find((e) => e.kind === 'review')
    expect(alphaReviewEv?.sourceSessionId).toBe('sess-a')
    expect(alphaReviewEv?.reviewVerdict).toBe('changes-requested')
    const alphaFileEv = alpha.task.evidence.find((e) => e.kind === 'file')
    expect(alphaFileEv?.sourceSessionId).toBe('sess-a')
    expect(alphaFileEv?.relatedReviewId).toBe('review:rev-12345678')

    const beta = listed.items.find((i) => i.task.workDir.includes('Beta'))!
    const betaView = deriveTaskView(beta.task)
    expect(betaView.status).not.toBe('verified')

    const rawIndex = await readFile(join(storeDir, 'index.json'), 'utf8')
    expect(rawIndex).not.toContain(['sk', 'shouldnotappear123456'].join('-'))
  })
})
