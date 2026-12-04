import { describe, expect, it } from 'vitest'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  buildAiVaultLiveBubbles,
  collectDismissibleMessageIds,
  parseBubblePaneKey,
  RECENT_MESSAGE_BUBBLE_WINDOW_MS,
  sliceAppleBubbleStack
} from './ai-vault-live-bubbles-model'

function makeEntry(overrides: Partial<AgentStatusEntry> & { paneKey: string }): AgentStatusEntry {
  return {
    state: 'working',
    prompt: '',
    updatedAt: 100_000,
    stateStartedAt: 100_000,
    stateHistory: [],
    ...overrides
  }
}

function makeAgentSessionTab(overrides: Partial<Tab> = {}): Tab {
  return {
    id: 'tab-1',
    entityId: 'session-1',
    worktreeId: 'wt-1',
    contentType: 'agent-session',
    label: 'Antigravity Chat',
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    groupId: 'group-1',
    ...overrides
  }
}

describe('ai-vault-live-bubbles-model (四角度状态机契约)', () => {
  it('角度1：正常排序、10分钟临界边界、脏 paneKey 解析与 Map 类数据源', () => {
    expect(parseBubblePaneKey('tab-42:leaf-9')).toEqual({ tabId: 'tab-42', leafId: 'leaf-9' })
    expect(parseBubblePaneKey('broken-key')).toEqual({ tabId: null, leafId: null })
    expect(parseBubblePaneKey(':leaf-only')).toEqual({ tabId: null, leafId: null })

    const now = 2_000_000
    const statusMap = new Map<string, AgentStatusEntry>([
      [
        'tab-edge-keep:leaf-1',
        makeEntry({
          paneKey: 'tab-edge-keep:leaf-1',
          state: 'done',
          agentType: 'codex',
          lastCompletedAssistantMessage: '刚好卡在10分钟边界',
          updatedAt: now - RECENT_MESSAGE_BUBBLE_WINDOW_MS,
          turnEndedAt: now - RECENT_MESSAGE_BUBBLE_WINDOW_MS
        })
      ],
      [
        'tab-edge-drop:leaf-2',
        makeEntry({
          paneKey: 'tab-edge-drop:leaf-2',
          state: 'done',
          agentType: 'codex',
          updatedAt: now - RECENT_MESSAGE_BUBBLE_WINDOW_MS - 1,
          turnEndedAt: now - RECENT_MESSAGE_BUBBLE_WINDOW_MS - 1
        })
      ],
      [
        'tab-perm-old:leaf-3',
        makeEntry({
          paneKey: 'tab-perm-old:leaf-3',
          state: 'waiting',
          agentType: 'claude',
          toolName: 'Bash',
          toolInput: 'pnpm test',
          stateStartedAt: now - 60_000,
          updatedAt: now - 10_000
        })
      ],
      [
        'tab-perm-new:leaf-4',
        makeEntry({
          paneKey: 'tab-perm-new:leaf-4',
          state: 'blocked',
          agentType: 'antigravity',
          toolName: 'Edit',
          toolInput: 'src/App.tsx',
          stateStartedAt: now - 2_000,
          updatedAt: now - 2_000
        })
      ]
    ])

    const bubbles = buildAiVaultLiveBubbles({
      now,
      agentStatusByPaneKey: statusMap,
      unifiedTabsByWorktree: {
        'wt-1': [
          makeAgentSessionTab({
            id: 'tab-perm-new',
            entityId: 'sess-agy-1',
            label: '修复登录页样式'
          })
        ]
      }
    })

    expect(bubbles.map((item) => [item.paneKey, item.kind])).toEqual([
      ['tab-perm-new:leaf-4', 'permission'],
      ['tab-perm-old:leaf-3', 'permission'],
      ['tab-edge-keep:leaf-1', 'message']
    ])
    expect(bubbles[0]?.structuredSession?.sessionId).toBe('sess-agy-1')
    expect(bubbles[1]?.structuredSession).toBeNull()
  })

  it('角度2：过滤子代理/未确认恢复/会话边界/中断/运行中，并兼容仅靠 orcaSessionId 匹配旧数据', () => {
    const now = 1_000_000
    const bubbles = buildAiVaultLiveBubbles({
      now,
      agentStatusByPaneKey: {
        'tab-working:l1': makeEntry({ paneKey: 'tab-working:l1', state: 'working' }),
        'tab-child:l1': makeEntry({
          paneKey: 'tab-child:l1',
          state: 'waiting',
          orchestration: { taskId: 't1', dispatchId: 'd1' }
        }),
        'tab-boundary:l1': makeEntry({
          paneKey: 'tab-boundary:l1',
          state: 'done',
          sessionBoundary: true,
          updatedAt: now - 500
        }),
        'tab-interrupted:l1': makeEntry({
          paneKey: 'tab-interrupted:l1',
          state: 'done',
          interrupted: true,
          updatedAt: now - 500
        }),
        'tab-restored:l1': makeEntry({
          paneKey: 'tab-restored:l1',
          state: 'waiting',
          restoredUnconfirmed: true,
          stateStartedAt: now - 500
        }),
        'legacy-pane:l1': makeEntry({
          paneKey: 'legacy-pane:l1',
          state: 'waiting',
          orcaSessionId: 'legacy-sess-99',
          stateStartedAt: now - 300
        })
      },
      unifiedTabsByWorktree: {
        'wt-legacy': [
          makeAgentSessionTab({
            id: 'tab-different-id',
            worktreeId: 'wt-legacy',
            entityId: 'legacy-sess-99',
            label: '旧会话兼容'
          })
        ]
      }
    })

    expect(bubbles).toHaveLength(1)
    expect(bubbles[0]?.structuredSession?.sessionId).toBe('legacy-sess-99')
    expect(bubbles[0]?.title).toBe('旧会话兼容')
  })

  it('角度3：一键清消息绝不误清待授权项，且旧事件关闭后新一轮审批自动重新弹出', () => {
    const now = 1_000_000
    const initial = buildAiVaultLiveBubbles({
      now,
      agentStatusByPaneKey: {
        't1:l1': makeEntry({ paneKey: 't1:l1', state: 'waiting', stateStartedAt: now - 500 }),
        't2:l2': makeEntry({ paneKey: 't2:l2', state: 'done', turnEndedAt: now - 200 })
      },
      unifiedTabsByWorktree: {}
    })

    const clearedIds = collectDismissibleMessageIds(initial)
    expect(clearedIds).toEqual([initial[1]!.id])

    const afterClear = buildAiVaultLiveBubbles({
      now: now + 5_000,
      dismissedIds: new Set(clearedIds),
      agentStatusByPaneKey: {
        't1:l1': makeEntry({ paneKey: 't1:l1', state: 'waiting', stateStartedAt: now - 500 }),
        't2:l2': makeEntry({ paneKey: 't2:l2', state: 'waiting', stateStartedAt: now + 4_000 })
      },
      unifiedTabsByWorktree: {}
    })

    expect(afterClear.map((item) => item.paneKey)).toEqual(['t2:l2', 't1:l1'])
  })

  it('角度4：异常连接ID/缺省字段安全降级，堆叠切片在各数量边界不越界', () => {
    const now = 500_000
    const bubbles = buildAiVaultLiveBubbles({
      now,
      agentStatusByPaneKey: {
        't1:l1': makeEntry({
          paneKey: 't1:l1',
          state: 'waiting',
          connectionId: 'not-a-valid-host-id',
          stateStartedAt: now - 100
        }),
        't2:l2': makeEntry({ paneKey: 't2:l2', state: 'blocked', stateStartedAt: now - 200 }),
        't3:l3': makeEntry({ paneKey: 't3:l3', state: 'done', updatedAt: now - 300 }),
        't4:l4': makeEntry({ paneKey: 't4:l4', state: 'done', updatedAt: now - 400 })
      },
      unifiedTabsByWorktree: {}
    })

    expect(bubbles[0]?.executionHostId).toBeNull()
    expect(bubbles[0]?.structuredSession).toBeNull()

    expect(sliceAppleBubbleStack([], false)).toEqual({
      visibleItems: [],
      stackedCount: 0,
      permissionCount: 0,
      messageCount: 0
    })

    const collapsed = sliceAppleBubbleStack(bubbles, false, 0)
    expect(collapsed.visibleItems).toHaveLength(1)
    expect(collapsed.stackedCount).toBe(3)

    const expanded = sliceAppleBubbleStack(bubbles, true)
    expect(expanded.visibleItems).toHaveLength(4)
    expect(expanded.stackedCount).toBe(0)
  })
})
