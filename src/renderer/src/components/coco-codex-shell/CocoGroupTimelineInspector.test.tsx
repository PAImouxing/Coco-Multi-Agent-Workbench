// @vitest-environment happy-dom
import React, { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BotGroupMessage } from '../../../../shared/bots/bot-group-schema'
import { TIMELINE_DEFAULT_WIDTH } from '../../../../shared/timeline'
import { CocoGroupTimelineInspector, type GroupInspectorTabKey } from './CocoGroupTimelineInspector'

const sampleMessages: BotGroupMessage[] = [
  {
    id: 'msg-1',
    groupId: 'grp-1',
    sequence: 1,
    author: { kind: 'owner' },
    text: '拍板按方案 A 推进时间线右侧常驻边栏',
    createdAt: 1_700_000_000_000,
    turns: [
      {
        operationId: 'op-1',
        botId: 'bot-cmd',
        botName: 'Claude Code',
        avatar: null,
        agent: 'claude',
        sessionId: 'sess-1',
        reply: '收到，开始分派任务',
        mailed: ['bot-codex']
      }
    ]
  },
  {
    id: 'msg-2',
    groupId: 'grp-1',
    sequence: 2,
    author: { kind: 'bot', id: 'bot-cmd', name: 'Claude Code' },
    text: '@Codex 请核查限流白名单',
    createdAt: 1_700_000_018_000,
    requester: { id: 'bot-cmd', name: 'Claude Code' },
    turns: [
      {
        operationId: 'op-2',
        botId: 'bot-codex',
        botName: 'Codex',
        avatar: null,
        agent: 'codex',
        sessionId: 'sess-2',
        reply: '已核查，登录页免限流',
        workerDispatchIds: ['wk-1', 'wk-2', 'wk-3']
      }
    ],
    remoteAsks: [
      {
        environmentId: 'env-remote-1',
        botId: 'bot-remote',
        chatSessionId: 'chat-remote-1',
        name: 'Antigravity',
        avatar: null,
        agent: 'antigravity',
        computer: 'remote-box',
        joinedAfter: 0,
        requestId: 'req-1',
        state: 'failed',
        error: '会话未打开'
      }
    ]
  }
]

function InspectorHarness(props: {
  messages: readonly BotGroupMessage[]
  onJumpToAnchor?: (anchorId: string, messageId?: string) => void
}): React.JSX.Element {
  const [tab, setTab] = useState<GroupInspectorTabKey>('timeline')
  return (
    <div style={{ display: 'flex', width: '1280px', height: '720px' }}>
      <CocoGroupTimelineInspector
        commanderAgentId="claude"
        commanderBotId="bot-cmd"
        commanderName="Claude Code"
        messages={props.messages}
        activeOperationIds={new Set<string>()}
        observedTurnDurationsMs={new Map<string, number>()}
        matchedWorktrees={{ repo: null, worktrees: [], explicitlyBound: false }}
        activeWorktreeId={null}
        activeTab={tab}
        onSelectTab={setTab}
        onJumpToAnchor={props.onJumpToAnchor ?? (() => {})}
        onWorktreeAction={() => {}}
      />
    </div>
  )
}

describe('CocoGroupTimelineInspector', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders 3 fixed tabs without Members tab or Replay demo button and shows empty state on fresh room', () => {
    render(<InspectorHarness messages={[]} />)

    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((t) => t.textContent?.replace(/\d+/g, '').trim())).toEqual([
      '时间线',
      '任务',
      '改动'
    ])
    expect(screen.queryByRole('tab', { name: /成员/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /回放动态/ })).toBeNull()
    expect(screen.getByText(/新会话尚未产生协作记录/)).toBeTruthy()
  })

  it('projects real messages, filters exchange/error nodes, and jumps to anchor on click', () => {
    const onJump = vi.fn()
    render(<InspectorHarness messages={sampleMessages} onJumpToAnchor={onJump} />)

    expect(screen.getByText('Claude Code')).toBeTruthy()
    expect(screen.getByText('Codex')).toBeTruthy()
    expect(screen.getByText('Antigravity')).toBeTruthy()

    // Filter to errors only
    fireEvent.click(screen.getByRole('button', { name: /出错/ }))
    expect(screen.getByText('Antigravity')).toBeTruthy()
    expect(screen.queryByText('拍板按方案 A 推进时间线右侧常驻边栏')).toBeNull()

    // Click node jumps to anchor without mutating external route
    fireEvent.click(screen.getByText('Antigravity'))
    expect(onJump).toHaveBeenCalledWith('req-1', 'msg-2')

    // Switch to Tasks tab shows real folded worker tasks
    fireEvent.click(screen.getByRole('tab', { name: /任务/ }))
    expect(screen.getByText('子任务 wk-1')).toBeTruthy()
    expect(screen.getByText('其余 2 个子任务')).toBeTruthy()
  })

  it('defaults width to 276px and resets on separator double-click', () => {
    window.localStorage.setItem('coco.timeline.inspectorWidth', '420')
    render(<InspectorHarness messages={sampleMessages} />)

    const aside = screen.getByLabelText('右侧常驻时间线边栏')
    expect(aside.style.width).toBe('420px')

    const separator = screen.getByRole('separator', { name: '拖拽调整时间线边栏宽度' })
    fireEvent.doubleClick(separator)
    expect(aside.style.width).toBe(`${TIMELINE_DEFAULT_WIDTH}px`)
  })

  it('renders persisted measured duration, cancelled local/remote states, and retry badges cleanly', () => {
    const boundaryMessages: BotGroupMessage[] = [
      {
        id: 'msg-b1',
        groupId: 'grp-1',
        sequence: 1,
        author: { kind: 'owner' },
        text: '核查发布边界',
        createdAt: 1_700_000_000_000,
        turns: [
          {
            operationId: 'op-b1',
            botId: 'bot-cmd',
            botName: 'Claude Code',
            avatar: null,
            agent: 'claude',
            sessionId: 'sess-1',
            startedAt: 1_700_000_000_000,
            completedAt: 1_700_000_004_000,
            reply: '已派发',
            mailed: ['bot-codex']
          }
        ]
      },
      {
        id: 'msg-b2',
        groupId: 'grp-1',
        sequence: 2,
        author: { kind: 'bot', id: 'bot-cmd', name: 'Claude Code' },
        text: '@Codex 重试核查',
        createdAt: 1_700_000_020_000,
        requester: { id: 'bot-cmd', name: 'Claude Code' },
        turns: [
          {
            operationId: 'op-b2',
            botId: 'bot-codex',
            botName: 'Codex',
            avatar: null,
            agent: 'codex',
            sessionId: 'sess-2',
            startedAt: 1_700_000_020_000,
            completedAt: 1_700_000_026_000,
            retryCount: 1,
            reply: '重试成功'
          },
          {
            operationId: 'op-b3',
            botId: 'bot-antigravity',
            botName: 'Antigravity',
            avatar: null,
            agent: 'antigravity',
            sessionId: 'sess-3',
            startedAt: 1_700_000_021_000,
            completedAt: 1_700_000_023_000,
            cancelled: true
          }
        ],
        remoteAsks: [
          {
            environmentId: 'env-remote-2',
            botId: 'bot-remote-2',
            chatSessionId: 'chat-remote-2',
            name: 'Remote Reviewer',
            avatar: null,
            agent: 'claude',
            computer: 'build-box',
            joinedAfter: 0,
            requestId: 'req-stop-1',
            state: 'sent',
            stopped: true
          }
        ]
      }
    ]

    const { container } = render(<InspectorHarness messages={boundaryMessages} />)

    // Persisted measured durations appear on non-compact nodes without "~"
    expect(screen.getByText('4s')).toBeTruthy()
    expect(screen.getByText('6s')).toBeTruthy()
    expect(screen.getByText('2s')).toBeTruthy()

    // Cancelled local turn & stopped remote ask both render muted cancelled state without inflating error count
    const cancelledRows = container.querySelectorAll('.coco-tl-node-row[data-state="cancelled"]')
    expect(cancelledRows.length).toBe(2)
    expect(screen.getAllByText('已取消').length).toBe(2)
    expect(container.querySelectorAll('.coco-tl-node-row[data-error="true"]').length).toBe(0)
    expect(screen.getByRole('button', { name: /出错/ }).textContent).toContain('0')
  })
})
