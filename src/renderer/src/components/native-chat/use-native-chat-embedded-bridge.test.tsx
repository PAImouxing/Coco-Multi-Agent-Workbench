// @vitest-environment happy-dom

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NativeChatMessage } from '../../../../shared/native-chat/native-chat-types'
import { useNativeChatEmbeddedBridge } from './use-native-chat-embedded-bridge'

afterEach(cleanup)

function Harness(props: {
  isWorking: boolean
  messages: readonly NativeChatMessage[]
  onTurnEnded: () => void
  onAssistantTurnCompleted: () => void
}): null {
  useNativeChatEmbeddedBridge(
    {
      tabId: 'tab-1',
      sessionId: 'sess-1',
      embeddedHost: {
        onTurnEnded: props.onTurnEnded,
        onAssistantTurnCompleted: props.onAssistantTurnCompleted
      }
    },
    {
      isWorking: props.isWorking,
      messages: props.messages,
      contextUsage: null,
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
})
