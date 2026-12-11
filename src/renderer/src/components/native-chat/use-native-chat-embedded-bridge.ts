import { useCallback, useEffect, useMemo } from 'react'
import { summarizeContextUsage } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import type { StructuredAgentContextUsage } from '../../../../shared/agent-session/conversation-context/structured-agent-session-context-usage'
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
      sendBlockedReason: transport.sendBlockedReason ?? null,
      contextUsage,
      send: sendText,
      stop: () => onStop?.(),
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
    transport.sendBlockedReason,
    contextUsage,
    sendText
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
