// @vitest-environment happy-dom
import React, { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ScheduledApiKeyStatus } from '../../../../shared/api-tokens/custom-api-tokens'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import {
  CocoAutomationTimelineInspector,
  type AutomationInspectorTabKey
} from './CocoAutomationTimelineInspector'

const SAMPLE_AUTOMATION: Automation = {
  id: 'auto-1',
  name: '每日安全巡检',
  prompt: '巡检昨日变更',
  precheck: { command: 'git status --porcelain', timeoutSeconds: 10 },
  agentId: 'codex',
  projectId: 'repo-1',
  executionTargetType: 'local',
  executionTargetId: 'local',
  schedulerOwner: 'local_host_service',
  workspaceMode: 'new_per_run',
  workspaceId: 'wt-1',
  baseBranch: 'main',
  reuseSession: false,
  timezone: 'Asia/Shanghai',
  rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0',
  dtstart: 1_700_000_000_000,
  enabled: true,
  nextRunAt: 1_700_086_400_000,
  missedRunPolicy: 'run_once_within_grace',
  missedRunGraceMinutes: 30,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  cocoGuard: {
    requireApiKey: true,
    maxTurns: 12,
    maxConsecutiveFailures: 3,
    resetAt: 0
  }
}

const SAMPLE_RUNS: AutomationRun[] = [
  {
    id: 'run-ok',
    automationId: 'auto-1',
    title: '每日安全巡检',
    scheduledFor: 1_700_000_000_000,
    status: 'completed',
    trigger: 'scheduled',
    workspaceId: 'wt-1',
    sessionKind: 'chat',
    chatSessionId: 'chat-1',
    terminalSessionId: null,
    terminalPaneKey: null,
    terminalPtyId: null,
    outputSnapshot: {
      format: 'plain_text',
      content: '全部门禁与依赖扫描通过，无高危告警。',
      capturedAt: 1_700_000_018_000,
      truncated: false
    },
    precheckResult: {
      command: 'git status --porcelain',
      exitCode: 0,
      timedOut: false,
      durationMs: 420,
      stdout: 'M src/app.ts',
      stderr: '',
      stdoutTruncated: false,
      stderrTruncated: false,
      error: null,
      startedAt: 1_700_000_000_000,
      completedAt: 1_700_000_000_420
    },
    usage: {
      status: 'known',
      provider: 'codex',
      model: 'gpt-5',
      inputTokens: 1200,
      outputTokens: 300,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningOutputTokens: 0,
      totalTokens: 1500,
      estimatedCostUsd: 0.01,
      estimatedCostSource: 'api_equivalent',
      providerSessionId: null,
      attribution: null,
      collectedAt: 1_700_000_018_000,
      unavailableReason: null,
      unavailableMessage: null
    },
    error: null,
    startedAt: 1_700_000_000_500,
    dispatchedAt: 1_700_000_001_000,
    createdAt: 1_700_000_000_000
  },
  {
    id: 'run-tos',
    automationId: 'auto-1',
    title: '每日安全巡检',
    scheduledFor: 1_699_913_600_000,
    status: 'skipped_needs_interactive_auth',
    trigger: 'scheduled',
    workspaceId: 'wt-1',
    sessionKind: 'chat',
    chatSessionId: null,
    terminalSessionId: null,
    terminalPaneKey: null,
    terminalPtyId: null,
    outputSnapshot: null,
    precheckResult: null,
    usage: null,
    error: '未配置官方 API Key',
    startedAt: null,
    dispatchedAt: null,
    createdAt: 1_699_913_600_000
  }
]

function Harness(props: {
  automation?: Automation
  runs?: AutomationRun[]
  apiKeyStatus: ScheduledApiKeyStatus | null
  onJump: (anchorId: string, run: AutomationRun | undefined, node?: unknown) => void
}): React.JSX.Element {
  const [tab, setTab] = useState<AutomationInspectorTabKey>('runs-rail')
  return (
    <CocoAutomationTimelineInspector
      automation={props.automation ?? SAMPLE_AUTOMATION}
      runs={props.runs ?? SAMPLE_RUNS}
      apiKeyStatus={props.apiKeyStatus}
      activeTab={tab}
      onSelectTab={setTab}
      onJumpToRun={props.onJump}
    />
  )
}

describe('CocoAutomationTimelineInspector', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders 2-Tab 运行轨|护栏, filters anomaly runs, and jumps to run anchor', () => {
    const onJump = vi.fn()
    const { container } = render(
      <Harness
        apiKeyStatus={{ configured: true, source: 'env', provider: 'openai' }}
        onJump={onJump}
      />
    )

    expect(screen.getByRole('tab', { name: /运行轨/ })).toBeTruthy()
    expect(screen.getByRole('tab', { name: /护栏/ })).toBeTruthy()
    expect(container.querySelectorAll('.coco-tl-arc-path')).toHaveLength(0)

    fireEvent.click(screen.getByText(/巡检完成 · 1\.5K tok/))
    expect(onJump).toHaveBeenCalledWith(
      'auto-run-run-ok',
      expect.objectContaining({ id: 'run-ok' }),
      expect.objectContaining({ id: 'run-ok' })
    )

    fireEvent.click(screen.getByRole('button', { name: /异常/ }))
    expect(screen.getByText(/ToS 闸门拦截/)).toBeTruthy()
    expect(screen.queryByText(/巡检完成 · 1\.5K tok/)).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: /护栏/ }))
    expect(screen.getByText('已绑定 · 环境变量')).toBeTruthy()
    expect(screen.getByText('0 / 3')).toBeTruthy()
    expect(screen.getByText('独立 Worktree')).toBeTruthy()
    expect(screen.getByText('预检：git status --porcelain')).toBeTruthy()
  })

  it('reflects unconfigured API key and tripped circuit breaker cleanly', () => {
    const onJump = vi.fn()
    const failedRuns: AutomationRun[] = [1, 2, 3].map((idx) => ({
      ...SAMPLE_RUNS[1],
      id: `fail-${idx}`,
      status: 'dispatch_failed',
      createdAt: 1_700_000_000_000 + idx * 1000
    }))

    render(
      <Harness
        automation={{ ...SAMPLE_AUTOMATION, enabled: false }}
        runs={failedRuns}
        apiKeyStatus={{ configured: false, source: 'none', provider: 'openai' }}
        onJump={onJump}
      />
    )

    fireEvent.click(screen.getByRole('tab', { name: /护栏/ }))
    expect(screen.getByText('未配置')).toBeTruthy()
    expect(screen.getByText('已熔断暂停')).toBeTruthy()
  })
})
