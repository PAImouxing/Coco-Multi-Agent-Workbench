// @vitest-environment happy-dom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  BUILTIN_COCO_AGENTS,
  DEFAULT_MODEL_SENTINEL,
  formatCocoThinkingLabel
} from './coco-codex-shell-types'
import { buildActiveSessionContextOverview } from '../right-sidebar/quota/context-diagnostics-model'
import type { CocoAgentQuotaSnapshot } from './coco-codex-quota-helper'
import type { CocoContextDiagnosticsModel } from './use-coco-context-diagnostics'
import { CocoComposerMenus } from './CocoComposerMenus'
import { CocoComposerRightControls } from './CocoComposerTray'

const EMPTY_QUOTA: CocoAgentQuotaSnapshot = {
  sourceLabel: 'Codex',
  primaryLabel: '5h',
  primaryValue: '100%',
  primaryRemainPercent: 100,
  primaryResetText: '',
  secondaryLabel: '周',
  secondaryValue: '100%',
  secondaryRemainPercent: 100,
  secondaryResetText: '',
  shortBarText: '',
  buckets: [],
  complianceNote: '',
  canRefresh: false
}

const EMPTY_DIAGNOSTICS: CocoContextDiagnosticsModel = {
  hasActiveConversation: false,
  overview: buildActiveSessionContextOverview([]),
  liveContextRows: [],
  snapshot: null,
  refreshing: false,
  canCompact: false,
  compacting: false,
  compactNow: async () => {},
  togglingGuardrail: null,
  guardrailError: null,
  refreshContext: async () => {},
  toggleGuardrail: async () => {}
}

describe('CocoComposerMenus & CocoComposerRightControls dynamic effort/model rendering', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders pure-Chinese 4-tier effort choices and preserves the Fast lightning toggle', () => {
    const onSelectThinking = vi.fn()
    const onToggleFastMode = vi.fn()
    const onClose = vi.fn()
    const efforts = ['low', 'medium', 'high', 'xhigh'].map((value) => ({
      value,
      label: formatCocoThinkingLabel(value)
    }))

    render(
      <CocoComposerMenus
        openMenu="thinking"
        menuPos={{ left: 24, bottom: 80 }}
        menuRef={React.createRef()}
        allWorktrees={[]}
        allAgents={BUILTIN_COCO_AGENTS}
        currentAgent={BUILTIN_COCO_AGENTS[1]!}
        currentModelId="gpt-5.4"
        modelOptions={[]}
        loadingModels={false}
        effortOptions={efforts}
        effectiveEffort="xhigh"
        fastModeSupported={true}
        fastModeEnabled={true}
        onToggleFastMode={onToggleFastMode}
        onClose={onClose}
        onSelectWorktree={vi.fn()}
        onOpenAddRepo={vi.fn()}
        onOpenCreateWorktree={vi.fn()}
        onSelectAgent={vi.fn()}
        onSelectModel={vi.fn()}
        onSelectThinking={onSelectThinking}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        quotaSnapshot={EMPTY_QUOTA}
        quotaTab="quota"
        contextDiagnostics={EMPTY_DIAGNOSTICS}
        refreshingQuota={false}
        onRefreshQuota={vi.fn()}
      />
    )

    expect(screen.getByText('思考深度')).toBeTruthy()
    expect(screen.getByText('低')).toBeTruthy()
    expect(screen.getByText('中')).toBeTruthy()
    expect(screen.getByText('高')).toBeTruthy()
    expect(screen.getByText('极高')).toBeTruthy()
    expect(screen.queryByText(/xhigh/i)).toBeNull()

    const fastBtn = screen.getByRole('button', { name: '极速模式' })
    expect(fastBtn.getAttribute('data-active')).toBe('true')
    fireEvent.click(fastBtn)
    expect(onToggleFastMode).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByText('极高'))
    expect(onSelectThinking).toHaveBeenCalledWith('xhigh')
  })

  it('hides thinking trigger completely when the selected model does not support effort or Fast', () => {
    render(
      <CocoComposerRightControls
        isWebAgent={false}
        openMenu={null}
        currentModelLabel="Gemini 2.5 Flash"
        supportsEffort={false}
        thinkingLabel={null}
        fastModeSupported={false}
        fastModeActive={false}
        draft="hello"
        embeddedBridge={null}
        onOpenPopover={vi.fn()}
        onSend={vi.fn()}
      />
    )

    expect(screen.getByText('Gemini 2.5 Flash')).toBeTruthy()
    expect(screen.queryByTitle(/思考深度/)).toBeNull()
    expect(screen.queryByRole('button', { name: '极速模式' })).toBeNull()
  })

  it('shows refresh trigger and clear notSignedIn hint in the model menu', () => {
    const onRefreshModels = vi.fn()
    render(
      <CocoComposerMenus
        openMenu="model"
        menuPos={{ left: 24, bottom: 80 }}
        menuRef={React.createRef()}
        allWorktrees={[]}
        allAgents={BUILTIN_COCO_AGENTS}
        currentAgent={BUILTIN_COCO_AGENTS[1]!}
        currentModelId={DEFAULT_MODEL_SENTINEL}
        modelOptions={[]}
        loadingModels={false}
        isStructuredAgent={true}
        catalogUnavailable={{ reason: 'notSignedIn' }}
        onRefreshModels={onRefreshModels}
        effortOptions={[]}
        effectiveEffort={null}
        onClose={vi.fn()}
        onSelectWorktree={vi.fn()}
        onOpenAddRepo={vi.fn()}
        onOpenCreateWorktree={vi.fn()}
        onSelectAgent={vi.fn()}
        onSelectModel={vi.fn()}
        onSelectThinking={vi.fn()}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        quotaSnapshot={EMPTY_QUOTA}
        quotaTab="quota"
        contextDiagnostics={EMPTY_DIAGNOSTICS}
        refreshingQuota={false}
        onRefreshQuota={vi.fn()}
      />
    )

    expect(screen.getByText(/尚未登录/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '刷新模型目录' }))
    expect(onRefreshModels).toHaveBeenCalledTimes(1)
  })

  it('disables Fast lightning toggle and effort choices when live session marks settable=false', () => {
    const onToggleFastMode = vi.fn()
    const onSelectThinking = vi.fn()
    render(
      <CocoComposerMenus
        openMenu="thinking"
        menuPos={{ left: 24, bottom: 80 }}
        menuRef={React.createRef()}
        allWorktrees={[]}
        allAgents={BUILTIN_COCO_AGENTS}
        currentAgent={BUILTIN_COCO_AGENTS[1]!}
        currentModelId="gpt-5.4"
        modelOptions={[]}
        loadingModels={false}
        effortOptions={[{ value: 'auto', label: '自动' }]}
        effectiveEffort="auto"
        effortSettable={false}
        effortDisabledReason="会话启动后可调整"
        fastModeSupported={true}
        fastModeSettable={false}
        fastModeDisabledReason="会话启动后可调整"
        fastModeEnabled={false}
        onToggleFastMode={onToggleFastMode}
        onClose={vi.fn()}
        onSelectWorktree={vi.fn()}
        onOpenAddRepo={vi.fn()}
        onOpenCreateWorktree={vi.fn()}
        onSelectAgent={vi.fn()}
        onSelectModel={vi.fn()}
        onSelectThinking={onSelectThinking}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        quotaSnapshot={EMPTY_QUOTA}
        quotaTab="quota"
        contextDiagnostics={EMPTY_DIAGNOSTICS}
        refreshingQuota={false}
        onRefreshQuota={vi.fn()}
      />
    )

    const fastBtn = screen.getByRole('button', { name: '极速模式' })
    expect(fastBtn.hasAttribute('disabled')).toBe(true)
    expect(fastBtn.getAttribute('title')).toBe('会话启动后可调整')
    const autoBtn = screen.getByText('自动').closest('button')!
    expect(autoBtn.hasAttribute('disabled')).toBe(true)
  })

  it('omits the agent settings button when quota popover tab is open', () => {
    render(
      <CocoComposerMenus
        openMenu="quota"
        menuPos={{ left: 24, bottom: 80 }}
        menuRef={React.createRef()}
        allWorktrees={[]}
        allAgents={BUILTIN_COCO_AGENTS}
        currentAgent={BUILTIN_COCO_AGENTS[1]!}
        currentModelId="gpt-5.4"
        modelOptions={[]}
        loadingModels={false}
        effortOptions={[]}
        effectiveEffort={null}
        onClose={vi.fn()}
        onSelectWorktree={vi.fn()}
        onOpenAddRepo={vi.fn()}
        onOpenCreateWorktree={vi.fn()}
        onSelectAgent={vi.fn()}
        onSelectModel={vi.fn()}
        onSelectThinking={vi.fn()}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        quotaSnapshot={EMPTY_QUOTA}
        quotaTab="quota"
        contextDiagnostics={EMPTY_DIAGNOSTICS}
        refreshingQuota={false}
        onRefreshQuota={vi.fn()}
      />
    )

    expect(screen.queryByText('管理代理与 API Key')).toBeNull()
  })

  it('renders honest sessionMatched=false fallback, readGuardMode, and safety card visibility in context tab', () => {
    const withDataDiagnostics: CocoContextDiagnosticsModel = {
      ...EMPTY_DIAGNOSTICS,
      snapshot: {
        collectedAt: Date.now(),
        scope: 'current',
        agyDartInstalled: true,
        savings: {
          rawBytes: 100_000,
          returnedBytes: 40_000,
          savedBytes: 60_000,
          savedTokens: 15_000,
          savingsPercent: 60,
          indexedChunks: 8,
          indexedSources: 2,
          interceptionsCount: 1,
          sessionMatched: false
        },
        safety: {
          windowHours: 5,
          precheckCalls: 12,
          precheckLimit: 60,
          heavyCalls: 3,
          heavyFalsePositiveRate: 33,
          heavyAvgChars: 1200,
          heavyDurationMs: 420,
          recentHeavy5mCount: 1,
          backgroundSharePercent: 18,
          backgroundRequests: 15,
          totalRequests: 84,
          topReason: { name: 'rm_rf_guard', count: 2, sharePercent: 67 }
        },
        storage: {
          engineLabel: 'SQLite',
          dbBytes: 24_576,
          cliFilterEnabled: true,
          readDedupEnabled: true,
          cliFilterLockedByConfig: false,
          readDedupLockedByConfig: false,
          watchdogEnabled: false,
          watchdogLockedByConfig: false,
          guardrailTargetScope: 'current',
          inlineCapKb: 16,
          cutoffKb: 64,
          readGuardMode: 'strict'
        }
      }
    }

    const { rerender } = render(
      <CocoComposerMenus
        openMenu="quota"
        menuPos={{ left: 24, bottom: 80 }}
        menuRef={React.createRef()}
        allWorktrees={[]}
        allAgents={BUILTIN_COCO_AGENTS}
        currentAgent={BUILTIN_COCO_AGENTS[1]!}
        currentModelId="gpt-5.4"
        modelOptions={[]}
        loadingModels={false}
        effortOptions={[]}
        effectiveEffort={null}
        onClose={vi.fn()}
        onSelectWorktree={vi.fn()}
        onOpenAddRepo={vi.fn()}
        onOpenCreateWorktree={vi.fn()}
        onSelectAgent={vi.fn()}
        onSelectModel={vi.fn()}
        onSelectThinking={vi.fn()}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        quotaSnapshot={EMPTY_QUOTA}
        quotaTab="context"
        contextDiagnostics={withDataDiagnostics}
        refreshingQuota={false}
        onRefreshQuota={vi.fn()}
      />
    )

    expect(screen.getByText('当前会话暂无 agy-dart 记录')).toBeTruthy()
    expect(screen.queryByText(/已省 60%/)).toBeNull()
    expect(screen.getByText(/读拦截：严格/)).toBeTruthy()
    expect(screen.getByText('后台安检监测（近 5h · 全局）')).toBeTruthy()
    expect(screen.getByText('12/60')).toBeTruthy()
    expect(screen.getByText(/rm_rf_guard/)).toBeTruthy()

    const zeroSafetyDiagnostics: CocoContextDiagnosticsModel = {
      ...EMPTY_DIAGNOSTICS,
      snapshot: {
        ...withDataDiagnostics.snapshot!,
        savings: {
          ...withDataDiagnostics.snapshot!.savings!,
          sessionMatched: true,
          ledgerMode: 'v2_output_ledger',
          breakdown: {
            cliFilters: 2,
            readDedups: 1,
            diffReads: 1,
            fastTools: 0,
            interceptions: 1,
            commandGuards: 3,
            executions: 2,
            requestedBytes: 120_000
          }
        },
        safety: {
          windowHours: 5,
          precheckCalls: 0,
          precheckLimit: 60,
          heavyCalls: 0,
          heavyFalsePositiveRate: 0,
          heavyAvgChars: 0,
          heavyDurationMs: 0,
          recentHeavy5mCount: 0,
          backgroundSharePercent: 0,
          backgroundRequests: 0,
          totalRequests: 0,
          topReason: null
        },
        storage: {
          ...withDataDiagnostics.snapshot!.storage!,
          readGuardMode: 'soft'
        }
      }
    }

    rerender(
      <CocoComposerMenus
        openMenu="quota"
        menuPos={{ left: 24, bottom: 80 }}
        menuRef={React.createRef()}
        allWorktrees={[]}
        allAgents={BUILTIN_COCO_AGENTS}
        currentAgent={BUILTIN_COCO_AGENTS[1]!}
        currentModelId="gpt-5.4"
        modelOptions={[]}
        loadingModels={false}
        effortOptions={[]}
        effectiveEffort={null}
        onClose={vi.fn()}
        onSelectWorktree={vi.fn()}
        onOpenAddRepo={vi.fn()}
        onOpenCreateWorktree={vi.fn()}
        onSelectAgent={vi.fn()}
        onSelectModel={vi.fn()}
        onSelectThinking={vi.fn()}
        onOpenTerminal={vi.fn()}
        onOpenDiff={vi.fn()}
        onOpenPreview={vi.fn()}
        quotaSnapshot={EMPTY_QUOTA}
        quotaTab="context"
        contextDiagnostics={zeroSafetyDiagnostics}
        refreshingQuota={false}
        onRefreshQuota={vi.fn()}
      />
    )

    expect(screen.getByText('已省 60%')).toBeTruthy()
    expect(screen.getByText(/命令守卫 3/)).toBeTruthy()
    expect(screen.getByText(/沙盒执行 2/)).toBeTruthy()
    expect(screen.getByText(/读拦截：软拦截/)).toBeTruthy()
    expect(screen.queryByText(/后台安检监测/)).toBeNull()
  })
})
