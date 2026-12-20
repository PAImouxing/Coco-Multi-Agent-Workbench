// @vitest-environment happy-dom

import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import type { SessionOptionDescriptor } from '../../../../shared/native-chat/input/native-chat-session-options'
import type { NativeChatEmbeddedBridge } from './native-chat-view-types'
import { useNativeChatEmbeddedBridge } from './use-native-chat-embedded-bridge'

afterEach(cleanup)

function Harness(props: {
  isWorking: boolean
  messages: readonly NativeChatMessage[]
  optionSnapshot?: readonly SessionOptionDescriptor[]
  onBridgeChange?: (bridge: NativeChatEmbeddedBridge | null) => void
  onTurnEnded: () => void
  onAssistantTurnCompleted: () => void
}): null {
  useNativeChatEmbeddedBridge(
    {
      tabId: 'tab-1',
      sessionId: 'sess-1',
      embeddedHost: {
        onBridgeChange: props.onBridgeChange,
        onTurnEnded: props.onTurnEnded,
        onAssistantTurnCompleted: props.onAssistantTurnCompleted
      }
    },
    {
      isWorking: props.isWorking,
      messages: props.messages,
      contextUsage: null,
      optionSnapshot: props.optionSnapshot,
      setStructuredOption: vi.fn(async () => true)
    },
    {
      send: vi.fn(() => true),
      dispatchCommand: vi.fn(async () => ({ handled: true, accepted: true, error: null }))
    },
    undefined,
    true
  )
  return null
}

function makeEffortOption(currentValue: string): readonly SessionOptionDescriptor[] {
  return [
    {
      id: 'effort',
      label: 'Reasoning effort',
      category: 'thought_level',
      kind: {
        type: 'select',
        currentValue,
        choices: [
          { value: 'low', label: 'Low' },
          { value: 'high', label: 'High' }
        ]
      },
      valueSource: 'applied',
      transport: 'agent-session',
      settable: true
    }
  ]
}

describe('useNativeChatEmbeddedBridge onTurnEnded', () => {
  it('fires onTurnEnded on textless, tool-only, or cancelled turns without triggering text review', () => {
    const onTurnEnded = vi.fn()
    const onAssistantTurnCompleted = vi.fn()
    const userOnlyMessages: NativeChatMessage[] = [
      {
        id: 'u-1',
        role: 'user',
        source: 'transcript',
        timestamp: 1,
        blocks: [{ type: 'text', text: 'run diagnostics' }]
      }
    ]

    const { rerender } = render(
      <Harness
        isWorking={true}
        messages={userOnlyMessages}
        onTurnEnded={onTurnEnded}
        onAssistantTurnCompleted={onAssistantTurnCompleted}
      />
    )
    expect(onTurnEnded).not.toHaveBeenCalled()

    // Turn settles (cancelled or tool-only) with no assistant text block.
    rerender(
      <Harness
        isWorking={false}
        messages={userOnlyMessages}
        onTurnEnded={onTurnEnded}
        onAssistantTurnCompleted={onAssistantTurnCompleted}
      />
    )
    expect(onTurnEnded).toHaveBeenCalledTimes(1)
    expect(onAssistantTurnCompleted).not.toHaveBeenCalled()

    // Next turn produces assistant text: both callbacks fire once.
    rerender(
      <Harness
        isWorking={true}
        messages={userOnlyMessages}
        onTurnEnded={onTurnEnded}
        onAssistantTurnCompleted={onAssistantTurnCompleted}
      />
    )
    const withAssistantText: NativeChatMessage[] = [
      ...userOnlyMessages,
      {
        id: 'a-1',
        role: 'assistant',
        source: 'transcript',
        timestamp: 2,
        blocks: [{ type: 'text', text: 'Done.' }]
      }
    ]
    rerender(
      <Harness
        isWorking={false}
        messages={withAssistantText}
        onTurnEnded={onTurnEnded}
        onAssistantTurnCompleted={onAssistantTurnCompleted}
      />
    )
    expect(onTurnEnded).toHaveBeenCalledTimes(2)
    expect(onAssistantTurnCompleted).toHaveBeenCalledTimes(1)
  })

  it('binds dispatched effort immutably per assistant messageId without stamping pre-existing history or mutating prior turns (#12)', () => {
    let latestBridge: NativeChatEmbeddedBridge | null = null
    const onBridgeChange = vi.fn((bridge: NativeChatEmbeddedBridge | null) => {
      latestBridge = bridge
    })

    // Pre-existing history message has no send proof -> must NOT receive a dispatched effort badge
    const initialHistory: NativeChatMessage[] = [
      {
        id: 'hist-u-0',
        role: 'user',
        source: 'transcript',
        timestamp: 1,
        blocks: [{ type: 'text', text: 'old prompt' }]
      },
      {
        id: 'hist-a-0',
        role: 'assistant',
        source: 'transcript',
        timestamp: 2,
        blocks: [{ type: 'text', text: 'old reply' }]
      }
    ]

    const { rerender } = render(
      <Harness
        isWorking={false}
        messages={initialHistory}
        optionSnapshot={makeEffortOption('low')}
        onBridgeChange={onBridgeChange}
        onTurnEnded={vi.fn()}
        onAssistantTurnCompleted={vi.fn()}
      />
    )
    expect(latestBridge).not.toBeNull()
    expect(latestBridge!.dispatchedEffortByMessageId).toEqual({})

    // Turn 1 dispatched with effort = low
    act(() => {
      latestBridge!.send('turn 1')
    })

    // User immediately changes composer picker to high before Turn 1 finishes
    const afterTurn1Assistant: NativeChatMessage[] = [
      ...initialHistory,
      {
        id: 'u-1',
        role: 'user',
        source: 'transcript',
        timestamp: 3,
        blocks: [{ type: 'text', text: 'turn 1' }]
      },
      {
        id: 'a-1',
        role: 'assistant',
        source: 'transcript',
        timestamp: 4,
        blocks: [{ type: 'text', text: 'reply 1' }]
      }
    ]
    rerender(
      <Harness
        isWorking={true}
        messages={afterTurn1Assistant}
        optionSnapshot={makeEffortOption('high')}
        onBridgeChange={onBridgeChange}
        onTurnEnded={vi.fn()}
        onAssistantTurnCompleted={vi.fn()}
      />
    )
    rerender(
      <Harness
        isWorking={false}
        messages={afterTurn1Assistant}
        optionSnapshot={makeEffortOption('high')}
        onBridgeChange={onBridgeChange}
        onTurnEnded={vi.fn()}
        onAssistantTurnCompleted={vi.fn()}
      />
    )
    expect(latestBridge!.dispatchedEffortByMessageId).toEqual({ 'a-1': 'low' })
    expect(latestBridge!.dispatchedEffortByMessageId?.['hist-a-0']).toBeUndefined()

    // Turn 2 dispatched with effort = high -> binds 'high' to a-2 and keeps a-1 as 'low'
    act(() => {
      latestBridge!.send('turn 2')
    })
    const afterTurn2Assistant: NativeChatMessage[] = [
      ...afterTurn1Assistant,
      {
        id: 'u-2',
        role: 'user',
        source: 'transcript',
        timestamp: 5,
        blocks: [{ type: 'text', text: 'turn 2' }]
      },
      {
        id: 'a-2',
        role: 'assistant',
        source: 'transcript',
        timestamp: 6,
        blocks: [{ type: 'text', text: 'reply 2' }]
      }
    ]
    rerender(
      <Harness
        isWorking={true}
        messages={afterTurn2Assistant}
        optionSnapshot={makeEffortOption('high')}
        onBridgeChange={onBridgeChange}
        onTurnEnded={vi.fn()}
        onAssistantTurnCompleted={vi.fn()}
      />
    )
    rerender(
      <Harness
        isWorking={false}
        messages={afterTurn2Assistant}
        optionSnapshot={makeEffortOption('high')}
        onBridgeChange={onBridgeChange}
        onTurnEnded={vi.fn()}
        onAssistantTurnCompleted={vi.fn()}
      />
    )
    expect(latestBridge!.dispatchedEffortByMessageId).toEqual({
      'a-1': 'low',
      'a-2': 'high'
    })
  })
})
