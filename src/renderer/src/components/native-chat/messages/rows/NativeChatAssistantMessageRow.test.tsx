// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { deriveNativeChatRowContent } from '../../../../../../shared/native-chat/transcript/row-content/native-chat-row-content'
import { NativeChatCrossModelReviewContext } from '../actions/native-chat-cross-review-context'
import type { NativeChatForkRowAction } from '../actions/use-native-chat-fork'
import type { MessageRowProps } from './NativeChatMessageRow'
import { NativeChatAssistantMessageRow } from './NativeChatAssistantMessageRow'

afterEach(cleanup)

const mockCrossModelReview = vi.fn()

function renderAssistantRow(options?: { fork?: NativeChatForkRowAction; messageId?: string }) {
  const message: NativeChatMessage = {
    id: options?.messageId ?? 'msg-assistant-1',
    role: 'assistant',
    source: 'transcript',
    timestamp: 1_700_000_000_000,
    blocks: [{ type: 'text', text: '这是助手回复内容' }]
  }
  const props: MessageRowProps = {
    message,
    expandSignal: false,
    onScrollMessageToTop: vi.fn(),
    fork: options?.fork
  }
  const content = deriveNativeChatRowContent(message.blocks)
  const rowRef = { current: null }
  const scrollToTop = vi.fn()

  return render(
    <TooltipProvider>
      <NativeChatCrossModelReviewContext.Provider value={mockCrossModelReview}>
        <NativeChatAssistantMessageRow
          props={props}
          content={content}
          run={undefined}
          rowRef={rowRef}
          scrollToTop={scrollToTop}
        />
      </NativeChatCrossModelReviewContext.Provider>
    </TooltipProvider>
  )
}

describe('NativeChatAssistantMessageRow', () => {
  it('renders message content and fork control without the cross-model review button', () => {
    const fork: NativeChatForkRowAction = {
      support: { kind: 'unknown' },
      pendingItemId: null,
      request: vi.fn(() => Promise.resolve(undefined))
    }

    renderAssistantRow({ fork })

    expect(screen.getByText('这是助手回复内容')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Fork from this response' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Scroll this message to top' })).toBeDefined()
    expect(screen.queryByRole('button', { name: '跨模型只读评审' })).toBeNull()
  })

  it('renders scroll-to-top control without fork or cross-model review buttons when fork is absent', () => {
    renderAssistantRow()

    expect(screen.getByText('这是助手回复内容')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Fork from this response' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Scroll this message to top' })).toBeDefined()
    expect(screen.queryByRole('button', { name: '跨模型只读评审' })).toBeNull()
  })
})
