// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { TaskCenterListItem } from '../../../../shared/task-center/task-center-types'
import { resolveTimelineRailMetrics, type TimelineArc } from '../../../../shared/timeline'
import { useAppStore } from '@/store/index'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { buildArcPathGeometry } from './coco-timeline-svg-helper'
import { CocoTaskCenterView, type TaskCenterSourceNavTarget } from './CocoTaskCenterView'

const SAMPLE_TASK_ITEM: TaskCenterListItem = {
  task: {
    id: 'T-301',
    projectId: 'proj-coco',
    projectName: 'Coco',
    workspaceId: 'proj-coco',
    workspaceName: 'Coco',
    workDir: 'D:/demo/coco',
    branch: 'main',
    title: `任务中心 Phase 3 封装 ${['sk', '1234567890abcdef'].join('-')}`,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_300_000,
    currentVersion: {
      versionLabel: 'v2',
      gitHeadSha: 'abc1234',
      dirtyFingerprint: 'dirty-v2',
      changedFilesCount: 2,
      capturedAt: 1_700_000_250_000
    },
    evidence: [
      {
        id: 'ev-chat-1',
        kind: 'chat',
        createdAt: 1_700_000_010_000,
        title: '主对话启动方案',
        detail: 'Codex · 已确认设计',
        refId: 'C-001',
        versionLabel: 'v1',
        summaryLines: ['路径 C:\\Users\\alice\\secret\\demo.ts 已脱敏处理'],
        sourceSessionId: 'sess-live-1'
      },
      {
        id: 'ev-verify-old',
        kind: 'verify',
        createdAt: 1_700_000_050_000,
        title: '旧版本验证通过',
        detail: '门禁 · 12/12 通过',
        refId: 'V-001',
        versionLabel: 'v1',
        versionStamp: {
          versionLabel: 'v1',
          gitHeadSha: 'abc1234',
          dirtyFingerprint: 'dirty-v1',
          changedFilesCount: 1,
          capturedAt: 1_700_000_050_000
        },
        summaryLines: ['全部单测通过'],
        verificationPassed: true
      },
      {
        id: 'ev-file-2',
        kind: 'file',
        createdAt: 1_700_000_120_000,
        title: '后续代码变更使旧验证过期',
        detail: '修改 2 个文件',
        refId: 'D-002',
        versionLabel: 'v2',
        summaryLines: ['更新任务中心组件'],
        sourceSessionId: 'sess-deleted-999'
      },
      {
        id: 'ev-review-1',
        kind: 'review',
        createdAt: 1_700_000_180_000,
        title: '跨模型评审发现阻断项',
        detail: 'Claude Code · 需补回跳降级',
        refId: 'R-001',
        versionLabel: 'v2',
        summaryLines: ['缺少会话不存在时的降级提示'],
        reviewVerdict: 'blocked',
        sourceSessionId: 'sess-live-1'
      },
      {
        id: 'ev-repair-1',
        kind: 'repair',
        createdAt: 1_700_000_240_000,
        title: '已提交修补方案',
        detail: 'Codex · 补齐只读回跳降级',
        refId: 'F-001',
        versionLabel: 'v2',
        summaryLines: ['补齐会话存在性校验'],
        repairState: 'applied',
        relatedReviewId: 'R-001',
        sourceSessionId: 'sess-live-1'
      }
    ]
  },
  liveVersion: {
    versionLabel: 'v2',
    gitHeadSha: 'abc1234',
    dirtyFingerprint: 'dirty-v2',
    changedFilesCount: 2,
    capturedAt: 1_700_000_260_000
  }
}

describe('CocoTaskCenterView Phase 3 2-Tab & broken arc', () => {
  const originalApi = window.api

  beforeEach(() => {
    useAppStore.setState({ repos: [], activeWorktreeId: null })
    useCocoCodexShellStore.setState({
      recentSessions: [
        {
          id: 'sess-live-1',
          title: 'Phase 3 主对话',
          agentId: 'codex',
          worktreeId: 'wt-1',
          branch: 'main',
          updatedAt: 1_700_000_200_000
        }
      ]
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        pipelines: {
          listTaskCenter: vi.fn().mockResolvedValue({ items: [SAMPLE_TASK_ITEM] }),
          linkTaskCenterSession: vi.fn().mockResolvedValue({ items: [SAMPLE_TASK_ITEM] }),
          unlinkTaskCenterEvidence: vi.fn().mockResolvedValue({ items: [SAMPLE_TASK_ITEM] })
        }
      }
    })
  })

  afterEach(() => {
    cleanup()
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: originalApi
    })
    vi.restoreAllMocks()
  })

  it('renders task-audit 2-Tab rail without commander cursor and syncs row <-> detail <-> Esc', async () => {
    render(<CocoTaskCenterView onBackToChat={vi.fn()} onNavigateSource={vi.fn()} />)

    await waitFor(() => {
      expect(document.querySelector('[data-tl-anchor="ct-row-0"]')).toBeTruthy()
    })

    const inspector = document.querySelector<HTMLElement>('.coco-tl-inspector')
    expect(inspector?.dataset.dialect).toBe('task-audit')
    expect(document.querySelector('.coco-tl-commander-cursor')).toBeNull()

    const timelineTab = screen.getByRole('tab', { name: '因果轨' })
    const detailTab = screen.getByRole('tab', { name: /来源详情/ })
    expect(timelineTab.getAttribute('aria-selected')).toBe('true')
    expect(detailTab.getAttribute('aria-selected')).toBe('false')

    // 手切「来源详情」时无焦点则自动选中首条证据
    fireEvent.click(detailTab)
    expect(detailTab.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: '主对话启动方案' })).toBeTruthy()

    // 按 Esc 清空焦点并切回「因果轨」
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(timelineTab.getAttribute('aria-selected')).toBe('true')

    // 点击左侧行自动切至「来源详情」
    fireEvent.click(document.querySelector('[data-tl-anchor="ct-row-2"]')!)
    expect(detailTab.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('heading', { name: '后续代码变更使旧验证过期' })).toBeTruthy()
  })

  it('enforces read-only source jump, honest degradation, and redacted audit export', async () => {
    const onNavigateSource = vi.fn<(target: TaskCenterSourceNavTarget) => void>()
    render(<CocoTaskCenterView onBackToChat={vi.fn()} onNavigateSource={onNavigateSource} />)

    await waitFor(() => {
      expect(document.querySelector('[data-tl-anchor="ct-row-0"]')).toBeTruthy()
    })

    // 1. 会话存在 -> 展示主回跳按钮并触发只读回调
    fireEvent.click(document.querySelector('[data-tl-anchor="ct-row-0"]')!)
    const jumpChatBtn = screen.getByRole('button', { name: '跳回原对话' })
    fireEvent.click(jumpChatBtn)
    expect(onNavigateSource).toHaveBeenCalledWith({ route: 'chat', sessionId: 'sess-live-1' })

    // 2. 会话已删除 -> 隐藏主回跳按钮并展示只读降级提示
    fireEvent.click(document.querySelector('[data-tl-anchor="ct-row-2"]')!)
    expect(screen.queryByRole('button', { name: '跳回原对话' })).toBeNull()
    expect(screen.getByText(/原会话已不在当前历史列表中/)).toBeTruthy()

    // 3. verify 节点无 sourceRoute -> 不渲染主回跳按钮，保留脱敏复核清单复制
    fireEvent.click(document.querySelector('[data-tl-anchor="ct-row-1"]')!)
    expect(screen.queryByRole('button', { name: /跳回|查看工作流|查看跨模型评审/ })).toBeNull()

    const copyBtn = screen.getByRole('button', { name: '复制脱敏复核清单' })
    fireEvent.click(copyBtn)
    const preview = document.querySelector<HTMLElement>('[data-ct="export-pre"]')
    expect(preview).toBeTruthy()
    const exportedText = preview?.textContent ?? ''
    expect(exportedText).toContain('隐私护栏')
    expect(exportedText).toContain('[已过期]')
    expect(exportedText).not.toContain(['sk', '1234567890abcdef'].join('-'))
    expect(exportedText).not.toContain('C:\\Users\\alice\\secret\\demo.ts')
  })

  it('builds cross-node dashed broken arc and preserves short stub degradation', () => {
    const metrics = resolveTimelineRailMetrics(300)
    const crossBroken: TimelineArc = {
      id: 'arc-broken-1-2',
      kind: 'broken',
      fromIdx: 1,
      toIdx: 2,
      fromNodeId: 'ta-1-1',
      toNodeId: 'ta-1-2',
      agent: '门禁',
      durationText: '已过期',
      tone: 'err',
      lane: 0,
      progress: 'complete'
    }
    const crossGeom = buildArcPathGeometry(crossBroken, 40, 140, metrics, 260)
    expect(crossGeom?.dashed).toBe('4 3')
    expect(crossGeom?.secondaryOverlayY).toBe(101)
    expect(crossGeom?.d).toContain('140')

    const stubBroken: TimelineArc = {
      ...crossBroken,
      toIdx: 1,
      toNodeId: 'ta-1-1',
      durationText: undefined
    }
    const stubGeom = buildArcPathGeometry(stubBroken, 40, 40, metrics, 260)
    expect(stubGeom?.dashed).toBeUndefined()
    expect(stubGeom?.secondaryOverlayY).toBeUndefined()
  })
})
