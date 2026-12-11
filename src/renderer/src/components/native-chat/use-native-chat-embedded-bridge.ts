import { useCallback, useEffect, useMemo } from 'react'
import { summarizeContextUsage } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import type { StructuredAgentContextUsage } from '../../../../shared/agent-session/conversation-context/structured-agent-session-context-usage'
import type { AgentSessionConversationCommand } from '../../../../shared/agent-session/conversation-context/agent-session-conversation-command'
import type { StructuredAgentSessionCommandOutcome } from '../../../../shared/agent-session/view/structured-agent-session-composer'
import type { NativeChatEmbeddedHostOptions } from './native-chat-view-types'

export function useNativeChatEmbeddedBridge(
  props: {
    embeddedHost?: NativeChatEmbeddedHostOptions
    tabId: string
    sessionId: string
  },
  controller: {
    isWorking: boolean
    contextUsage: StructuredAgentContextUsage | null
    setStructuredOption: (id: string, value: string) => Promise<boolean>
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
      send: sendText,
      stop: () => onStop?.(),
      compact,
      setOption: controller.setStructuredOption
    })
  }, [
    onBridgeChange,
    props.tabId,
    props.sessionId,
    controller.isWorking,
    controller.setStructuredOption,
    onStop,
    canSend,
    canCompact,
    transport.sendBlockedReason,
    contextUsage,
    sendText,
    compact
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
