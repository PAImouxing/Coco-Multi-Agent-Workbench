// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { useMemo, useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { NativeChatLiveLine } from '../../../../../../shared/native-chat/transcript/row-content/native-chat-live-line'
import {
  NativeChatDisclosureContext,
  type NativeChatDisclosureStore
} from '../disclosure/native-chat-disclosure-store'
import { NativeChatReasoningRow } from './NativeChatReasoningRow'
import { NativeChatTurnActivityLine } from './NativeChatTurnActivityLine'

afterEach(() => {
  cleanup()
})

function StatefulDisclosureProvider({ children }: { children: React.ReactNode }) {
  const [map, setMap] = useState<ReadonlyMap<string, boolean>>(() => new Map())
  const [toolRunMeasurements] = useState(() => new Map())
  const store = useMemo<NativeChatDisclosureStore>(
    () => ({
      read: (key) => map.get(key),
      write: (key, open) => {
        setMap((prev) => {
          const next = new Map(prev)
          next.set(key, open)
          return next
        })
      },
      toolRunMeasurements
    }),
    [map, toolRunMeasurements]
  )
  return (
    <NativeChatDisclosureContext.Provider value={store}>
      {children}
    </NativeChatDisclosureContext.Provider>
  )
}

function makeLiveLine(markdown: string, id = 'reason-live-1'): NativeChatLiveLine {
  return {
    thinking: true,
    stopping: false,
    activityText: null,
    reasoning: {
      message: {
        id,
        role: 'reasoning',
        state: 'running',
        blocks: [],
        source: 'transcript',
        timestamp: 1,
        journalRevision: 1
      },
      markdown
    }
  }
}

describe('实时思考流默认展开与用户折叠保护', () => {
  it('NativeChatTurnActivityLine 流式思考默认展开，点击折叠后保持折叠', () => {
    const { container, getByRole, rerender } = render(
      <StatefulDisclosureProvider>
        <NativeChatTurnActivityLine line={makeLiveLine('先分析接口协议差异')} />
      </StatefulDisclosureProvider>
    )

    const header = container.querySelector('[data-native-chat-turn-activity="true"]')
    expect(header?.getAttribute('data-state')).toBe('open')

    const trigger = getByRole('button')
    fireEvent.click(trigger)
    expect(header?.getAttribute('data-state')).toBe('closed')

    // 后续持续来新思考片段，必须尊重用户手动折叠状态
    rerender(
      <StatefulDisclosureProvider>
        <NativeChatTurnActivityLine line={makeLiveLine('先分析接口协议差异，再检查边界条件')} />
      </StatefulDisclosureProvider>
    )
    expect(
      container.querySelector('[data-native-chat-turn-activity="true"]')?.getAttribute('data-state')
    ).toBe('closed')
  })

  it('NativeChatReasoningRow 流式态默认展开，完成后自动折叠，已完成历史行默认折叠', () => {
    const runningMsg = {
      id: 'reason-row-1',
      role: 'reasoning' as const,
      state: 'running' as const,
      timestamp: 1,
      journalRevision: 1
    }
    const { getByRole, rerender } = render(
      <StatefulDisclosureProvider>
        <NativeChatReasoningRow message={runningMsg} markdown="流式推理步骤" turnIsWorking />
      </StatefulDisclosureProvider>
    )

    const streamingBtn = getByRole('button')
    expect(streamingBtn.getAttribute('aria-expanded')).toBe('true')

    // 思考结束后且用户未手动点开/点关过：自动回落默认折叠
    rerender(
      <StatefulDisclosureProvider>
        <NativeChatReasoningRow
          message={{ ...runningMsg, state: 'completed', completedAt: 2000 }}
          markdown="流式推理步骤"
          turnIsWorking={false}
        />
      </StatefulDisclosureProvider>
    )
    expect(getByRole('button').getAttribute('aria-expanded')).toBe('false')

    // 已完成历史行初次渲染默认折叠，点击后展开
    cleanup()
    const finished = render(
      <StatefulDisclosureProvider>
        <NativeChatReasoningRow
          message={{
            id: 'reason-finished-1',
            role: 'reasoning',
            state: 'completed',
            timestamp: 1,
            completedAt: 3000,
            journalRevision: 1
          }}
          markdown="已完成历史思考"
          turnIsWorking={false}
        />
      </StatefulDisclosureProvider>
    )
    const finishedBtn = finished.getByRole('button')
    expect(finishedBtn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(finishedBtn)
    expect(finishedBtn.getAttribute('aria-expanded')).toBe('true')
  })
})
