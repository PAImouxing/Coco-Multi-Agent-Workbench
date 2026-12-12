import { describe, expect, it, vi } from 'vitest'
import {
  CrossModelReviewService,
  type CrossModelReviewTokenStore
} from './cross-model-review-service'
import type { CrossModelReviewEvent } from '../../shared/pipelines/cross-model-review-types'

function createMockTokenStore(): CrossModelReviewTokenStore {
  return {
    listSummaries: async () => [],
    resolveById: async () => null
  }
}

describe('CrossModelReviewService', () => {
  it('picks a different engine in read-only mode and parses structured findings', async () => {
    const events: CrossModelReviewEvent[] = []
    let capturedPermission = ''
    let capturedModelId = ''

    const service = new CrossModelReviewService({
      tokenStore: createMockTokenStore(),
      detectCli: (cmd) => (cmd === 'claude' || cmd === 'codex' ? `/bin/${cmd}` : null),
      gitDiffReader: async () => 'diff --git a/a.ts b/a.ts\n+const ok = true',
      emitEvent: (ev) => events.push(ev),
      agentRunner: async ({ step, model }) => {
        capturedPermission = step.permission
        capturedModelId = model.id
        return {
          ok: true,
          outputText: JSON.stringify({
            verdict: 'changes-requested',
            summary: '检出 1 个边界缺陷',
            findings: [
              {
                severity: 'P1',
                title: '空字符串未处理',
                detail: '会导致 trim 后报错',
                suggestion: '提前返回'
              }
            ]
          }),
          logTail: '',
          exitCode: 0,
          durationMs: 42,
          failureClass: null,
          errorMessage: null
        }
      }
    })

    const result = await service.startReview({
      sessionKey: 'sess-1',
      workDir: 'D:\\fake-repo',
      targetMode: 'message',
      authorAgentId: 'claude',
      focus: 'code-defects',
      includeGitDiff: true,
      userPrompt: '修复路径转义',
      assistantMarkdown: '我修改了路径转义函数。'
    })

    expect(capturedPermission).toBe('read-only')
    expect(capturedModelId).toBe('cli:codex:default')
    expect(result.status).toBe('done')
    expect(result.sameEngineFallback).toBe(false)
    expect(result.verdict).toBe('changes-requested')
    expect(result.findings).toHaveLength(1)
    expect(result.gitDiffIncluded).toBe(true)
    expect(events.map((e) => e.type)).toEqual(['started', 'completed'])
    expect(service.listReviews('sess-1')).toHaveLength(1)
  })

  it('marks sameEngineFallback when clean Windows has only one CLI installed', async () => {
    const service = new CrossModelReviewService({
      tokenStore: createMockTokenStore(),
      detectCli: (cmd) => (cmd === 'claude' ? '/bin/claude' : null),
      gitDiffReader: async () => '',
      emitEvent: () => {},
      agentRunner: async () => ({
        ok: true,
        outputText: '{"verdict":"pass","summary":"未见明显问题","findings":[]}',
        logTail: '',
        exitCode: 0,
        durationMs: 10,
        failureClass: null,
        errorMessage: null
      })
    })

    const result = await service.startReview({
      sessionKey: 'sess-single',
      workDir: '',
      targetMode: 'message',
      authorAgentId: 'claude',
      focus: 'fact-check',
      includeGitDiff: false,
      assistantMarkdown: '这是回答内容'
    })

    expect(result.sameEngineFallback).toBe(true)
    expect(result.verdict).toBe('pass')
  })

  it('enforces single-concurrency per workspace and supports AbortController cancellation', async () => {
    const events: CrossModelReviewEvent[] = []
    let releaseStarted!: () => void
    const startedPromise = new Promise<void>((resolve) => {
      releaseStarted = resolve
    })

    const service = new CrossModelReviewService({
      tokenStore: createMockTokenStore(),
      detectCli: (cmd) => (cmd === 'codex' ? '/bin/codex' : null),
      gitDiffReader: async () => '',
      emitEvent: (ev) => events.push(ev),
      agentRunner: async ({ signal }) => {
        releaseStarted()
        await new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true })
        })
        return {
          ok: false,
          outputText: '',
          logTail: '',
          exitCode: null,
          durationMs: 15,
          failureClass: 'cancelled',
          errorMessage: 'cancelled'
        }
      }
    })

    const firstPromise = service.startReview({
      sessionKey: 'sess-lock',
      workDir: 'D:\\repo-lock',
      targetMode: 'message',
      authorAgentId: 'claude',
      focus: 'code-defects',
      includeGitDiff: false,
      assistantMarkdown: 'first'
    })

    await startedPromise

    await expect(
      service.startReview({
        sessionKey: 'sess-lock',
        workDir: 'D:\\repo-lock',
        targetMode: 'message',
        authorAgentId: 'claude',
        focus: 'code-defects',
        includeGitDiff: false,
        assistantMarkdown: 'second'
      })
    ).rejects.toThrow(/已有跨模型评审正在运行/)

    expect(service.cancelByScope({ workDir: 'D:\\repo-lock', sessionKey: 'sess-lock' })).toBe(true)
    const cancelled = await firstPromise
    expect(cancelled.status).toBe('cancelled')
    expect(events.map((e) => e.type)).toEqual(['started', 'cancelled'])
  })

  it('surfaces workspaceMutationWarning when read-only guardrail blocks file tampering', async () => {
    const service = new CrossModelReviewService({
      tokenStore: createMockTokenStore(),
      detectCli: (cmd) => (cmd === 'codex' ? '/bin/codex' : null),
      gitDiffReader: async () => '',
      emitEvent: vi.fn(),
      agentRunner: async () => ({
        ok: false,
        outputText: '',
        logTail: '',
        exitCode: 0,
        durationMs: 20,
        failureClass: 'agent_error',
        errorMessage: '只读步骤越权改动了目标目录文件（src/index.ts），已按护栏拦截。'
      })
    })

    const result = await service.startReview({
      sessionKey: 'sess-guard',
      workDir: 'D:\\repo-guard',
      targetMode: 'message',
      authorAgentId: 'claude',
      focus: 'code-defects',
      includeGitDiff: false,
      assistantMarkdown: 'test'
    })

    expect(result.status).toBe('failed')
    expect(result.workspaceClean).toBe(false)
    expect(result.workspaceMutationWarning).toContain('只读步骤越权改动了目标目录文件')
  })

  it('validates workspace-diff mode requires diff or pasted snippet', async () => {
    const service = new CrossModelReviewService({
      tokenStore: createMockTokenStore(),
      detectCli: (cmd) => (cmd === 'codex' ? '/bin/codex' : null),
      gitDiffReader: async () => '',
      emitEvent: vi.fn()
    })

    await expect(
      service.startReview({
        sessionKey: 'sess-pty',
        workDir: 'D:\\repo-empty',
        targetMode: 'workspace-diff',
        authorAgentId: 'claude',
        focus: 'architecture',
        includeGitDiff: true,
        customSnippet: ''
      })
    ).rejects.toThrow(/暂无 git diff/)
  })
})

describe('评审准备与身份边界', () => {
  const request = {
    workDir: 'D:/mock',
    sessionKey: 'a',
    authorAgentId: 'claude',
    targetMode: 'message',
    assistantMarkdown: '正文',
    focus: 'code-defects',
    includeGitDiff: true
  } as const
  const deps = {
    tokenStore: createMockTokenStore(),
    detectCli: (cmd: string) => (['claude', 'codex'].includes(cmd) ? cmd : null),
    emitEvent: vi.fn(),
    agentRunner: vi.fn(async () => {
      throw new Error('模拟启动失败')
    })
  }
  it('读取范围前占锁，其他会话无法取消，取消或异常后均释放', async () => {
    const reader = vi
      .fn<() => Promise<string>>()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockRejectedValueOnce(new Error('模拟读取失败'))
      .mockResolvedValue('')
    const service = new CrossModelReviewService({ ...deps, gitDiffReader: reader })
    const initial = service.startReview(request)
    await expect(service.startReview({ ...request, workDir: 'd:/mock/.' })).rejects.toThrow(
      '正在运行'
    )
    expect(service.cancelByScope({ ...request, sessionKey: 'b' })).toBe(false)
    expect(service.cancelByScope(request)).toBe(true)
    await expect(initial).rejects.toThrow()
    await expect(service.startReview(request)).rejects.toThrow('模拟读取失败')
    expect((await service.startReview(request)).status).toBe('failed')
    expect((await service.startReview(request)).status).toBe('failed')
  })
  it('存在两个引擎时也以实际模型及用户选择判断同源', async () => {
    const service = new CrossModelReviewService({ ...deps, gitDiffReader: async () => '' })
    const same = { ...request, authorModelName: 'gpt-5', reviewerModelId: 'cli:codex:default' }
    await expect(service.startReview({ ...same, triggeredAutomatically: true })).rejects.toThrow(
      '仅允许手动'
    )
    expect((await service.startReview(same)).sameEngineFallback).toBe(true)
  })
})
