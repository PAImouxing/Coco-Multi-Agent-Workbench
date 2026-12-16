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
        onOpenAgentSettings={vi.fn()}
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
        onOpenAgentSettings={vi.fn()}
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
        onOpenAgentSettings={vi.fn()}
      />
    )

    const fastBtn = screen.getByRole('button', { name: '极速模式' })
    expect(fastBtn.hasAttribute('disabled')).toBe(true)
    expect(fastBtn.getAttribute('title')).toBe('会话启动后可调整')
    const autoBtn = screen.getByText('自动').closest('button')!
    expect(autoBtn.hasAttribute('disabled')).toBe(true)
  })
})
