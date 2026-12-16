import { useCallback, useEffect, useMemo, useRef } from 'react'
import { summarizeContextUsage } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import {
  isTextBlock,
  type NativeChatMessage
} from '../../../../shared/native-chat/native-chat-types'
import type { StructuredAgentContextUsage } from '../../../../shared/agent-session/conversation-context/structured-agent-session-context-usage'
import type { AgentSessionConversationCommand } from '../../../../shared/agent-session/conversation-context/agent-session-conversation-command'
import type { StructuredAgentSessionCommandOutcome } from '../../../../shared/agent-session/view/structured-agent-session-composer'
import type { SessionOptionDescriptor } from '../../../../shared/native-chat/input/native-chat-session-options'
import type { NativeChatEmbeddedHostOptions } from './native-chat-view-types'

function extractMessageText(message: NativeChatMessage): string {
  return message.blocks
    .filter(isTextBlock)
    .map((block) => block.text)
    .join('\n')
    .trim()
}

function findPrecedingUserPrompt(
  messages: readonly NativeChatMessage[],
  targetMessageId: string
): string | null {
  const index = messages.findIndex((item) => item.id === targetMessageId)
  const searchFrom = index !== -1 ? index - 1 : messages.length - 1
  for (let i = searchFrom; i >= 0; i -= 1) {
    const candidate = messages[i]
    if (candidate?.role === 'user') {
      const text = extractMessageText(candidate)
      if (text) {
        return text
      }
    }
  }
  return null
}

export function useNativeChatEmbeddedBridge(
  props: {
    embeddedHost?: NativeChatEmbeddedHostOptions
    tabId: string
    sessionId: string
  },
  controller: {
    isWorking: boolean
    messages?: readonly NativeChatMessage[]
    contextUsage: StructuredAgentContextUsage | null
    optionSnapshot?: readonly SessionOptionDescriptor[]
    setStructuredOption: (id: string, value: string | boolean) => Promise<boolean>
  },
  transport: {
    send: (text: string, attachments: []) => boolean | 'queued' | Promise<boolean>
    sendBlockedReason?: string | null
    conversationCommands?: readonly AgentSessionConversationCommand[]
    dispatchCommand: (text: string) => Promise<StructuredAgentSessionCommandOutcome>
  },
  onStop: (() => void) | undefined,
  canSend: boolean
): void {
  const onBridgeChange = props.embeddedHost?.onBridgeChange
  const onAssistantTurnCompleted = props.embeddedHost?.onAssistantTurnCompleted
  const onTurnEnded = props.embeddedHost?.onTurnEnded
  const messagesRef = useRef<readonly NativeChatMessage[]>(controller.messages ?? [])
  messagesRef.current = controller.messages ?? []
  const getPrecedingUserPrompt = useCallback(
    (messageId: string) => findPrecedingUserPrompt(messagesRef.current, messageId),
    []
  )
  const wasWorkingRef = useRef(controller.isWorking)
  const lastCompletedMsgIdRef = useRef<string | null>(null)
  useEffect(() => {
    const wasWorking = wasWorkingRef.current
    wasWorkingRef.current = controller.isWorking
    if (!wasWorking || controller.isWorking) {
      return
    }
    // Always fire onTurnEnded even for tool-only, cancelled, failed, or textless turns.
    onTurnEnded?.()
    if (!onAssistantTurnCompleted) {
      return
    }
    const latestAssistant = messagesRef.current
      .toReversed()
      .find((item) => item.role === 'assistant' && extractMessageText(item).length > 0)
    if (!latestAssistant || latestAssistant.id === lastCompletedMsgIdRef.current) {
      return
    }
    lastCompletedMsgIdRef.current = latestAssistant.id
    onAssistantTurnCompleted({
      messageId: latestAssistant.id,
      assistantMarkdown: extractMessageText(latestAssistant),
      userPrompt: findPrecedingUserPrompt(messagesRef.current, latestAssistant.id),
      authorModel: latestAssistant.model
    })
  }, [controller.isWorking, controller.messages, onAssistantTurnCompleted, onTurnEnded])
  const contextUsage = useMemo(
    () => (controller.contextUsage ? summarizeContextUsage(controller.contextUsage) : null),
    [controller.contextUsage]
  )
  const sendText = useCallback((text: string) => transport.send(text, []), [transport])
  const canCompact = Boolean(
    transport.conversationCommands?.includes('compact') &&
    !controller.isWorking &&
    !transport.sendBlockedReason
  )
  const compact = useCallback(async () => {
    const outcome = await transport.dispatchCommand('/compact')
    return { ok: outcome.accepted, error: outcome.error }
  }, [transport])

  useEffect(() => {
    if (!onBridgeChange) {
      return
    }
    onBridgeChange({
      tabId: props.tabId,
      sessionId: props.sessionId,
      isWorking: controller.isWorking,
      canStop: Boolean(onStop),
      canSend,
      canCompact,
      sendBlockedReason: transport.sendBlockedReason ?? null,
      contextUsage,
      optionSnapshot: controller.optionSnapshot,
      send: sendText,
      stop: () => onStop?.(),
      compact,
      setOption: controller.setStructuredOption,
      getPrecedingUserPrompt
    })
  }, [
    onBridgeChange,
    props.tabId,
    props.sessionId,
    controller.isWorking,
    controller.optionSnapshot,
    controller.setStructuredOption,
    onStop,
    canSend,
    canCompact,
    transport.sendBlockedReason,
    contextUsage,
    sendText,
    compact,
    getPrecedingUserPrompt
  ])

  useEffect(() => {
    if (!onBridgeChange) {
      return
    }
    return () => {
      onBridgeChange(null)
    }
  }, [onBridgeChange])
}
