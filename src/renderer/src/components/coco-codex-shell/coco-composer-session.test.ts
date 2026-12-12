// @vitest-environment happy-dom
import { it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { checkChatBinding, useSessionDraft, useSessionDrafts } from './coco-composer-session'
import { dispatchAutoReviewFollowUp } from './coco-cross-review-helpers'
import type { CrossModelReviewRecord } from '../../../../shared/pipelines/cross-model-review-types'
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), info: vi.fn() } }))
const input = {
  sessionId: 's',
  agentId: 'claude',
  worktreeId: 'w',
  expectedAgent: 'claude',
  tabAgent: 'claude',
  bridgeTab: 't',
  web: false,
  session: {
    id: 's',
    agentId: 'claude',
    worktreeId: 'w',
    nativeTabId: 't',
    title: '会话',
    updatedAt: 1
  }
}
it('拒绝旧桥、错项目、错会话、错代理与网页发送', () => {
  expect(checkChatBinding(input)).toBeNull()
  for (const patch of [
    { web: true },
    { sessionId: 'other' },
    { worktreeId: 'other' },
    { agentId: 'other' },
    { tabAgent: 'other' },
    { bridgeTab: undefined },
    { bridgeTab: 'other' }
  ]) {
    expect(checkChatBinding({ ...input, ...patch })).toBeTruthy()
  }
})
it.each(['成功', '拒绝', '异常', '迟到'])(
  '仅凭本轮回执报告提交且每轮最多一次 · %s',
  async (kind) => {
    const record: CrossModelReviewRecord = {
      reviewId: 'r',
      status: 'done',
      verdict: 'changes-requested',
      reviewerLabel: 'cli',
      findings: [{ severity: 'P1', title: '问题', detail: '', suggestion: '' }],
      sessionKey: 's',
      workDir: 'w',
      targetMode: 'message',
      authorAgentId: 'claude',
      reviewerModelId: 'codex',
      reviewerTransport: 'cli',
      focus: 'code-defects',
      includeGitDiff: false,
      triggeredAutomatically: true,
      sameEngineFallback: false,
      summary: '',
      rawMarkdown: '',
      truncatedSections: [],
      gitDiffIncluded: false,
      workspaceClean: true,
      workspaceMutationWarning: null,
      failureClass: null,
      errorMessage: null,
      startedAt: 1,
      finishedAt: 2,
      durationMs: 1
    }
    const send = vi.fn(async () => {
      if (kind === '异常') {
        throw new Error('mock')
      }
      return kind !== '拒绝'
    })
    const accepted = vi.fn()
    const args = {
      record,
      guardMode: 'auto-repair' as const,
      bridge: { canSend: true, isWorking: false, send },
      autoRepairRoundsUsedRef: { current: 0 },
      nextTurnIsAutoRepairRef: { current: false },
      onAutoRepairTriggered: accepted,
      isCurrent: () => kind !== '迟到'
    }
    dispatchAutoReviewFollowUp(args)
    expect(accepted).not.toHaveBeenCalled()
    dispatchAutoReviewFollowUp(args)
    await Promise.resolve()
    expect(send).toHaveBeenCalledTimes(1)
    expect(accepted).toHaveBeenCalledTimes(kind === '成功' ? 1 : 0)
  }
)

function snapshot(key: string) {
  const view = renderHook(() => useSessionDraft(key))
  const value = view.result.current
  view.unmount()
  return value
}
it('会话间隔离附件与文字，迟到成功不清空新输入，失败保留原稿', () => {
  useSessionDrafts.setState({}, true)
  const first = snapshot('a')
  const file = { name: 'a.txt', path: 'a.txt', hasAbsolutePath: false }
  first.setDraft('原文')
  first.addAttachedFile(file)
  const pending = snapshot('a')
  expect(pending.begin()).toBe(true)
  expect(pending.begin()).toBe(false)
  expect(snapshot('b')).toMatchObject({ draft: '', attachedFiles: [] })
  snapshot('b').setDraft('另外一份')
  pending.setDraft('新内容')
  pending.finish(true)
  const updated = snapshot('a')
  expect(updated).toMatchObject({ draft: '新内容', attachedFiles: [file] })
  expect(updated.begin()).toBe(true)
  updated.finish(false)
  expect(snapshot('a').draft).toBe('新内容')
  updated.begin()
  updated.finish(true)
  expect(snapshot('a')).toMatchObject({ draft: '', attachedFiles: [] })
  expect(snapshot('b').draft).toBe('另外一份')
})
