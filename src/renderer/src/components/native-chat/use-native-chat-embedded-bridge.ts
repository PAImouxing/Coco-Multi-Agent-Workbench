import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { summarizeContextUsage } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import {
  isTextBlock,
  type NativeChatMessage
} from '../../../../shared/native-chat/native-chat-types'
import type { StructuredAgentContextUsage } from '../../../../shared/agent-session/conversation-context/structured-agent-session-context-usage'
import type { AgentSessionConversationCommand } from '../../../../shared/agent-session/conversation-context/agent-session-conversation-command'
import type { StructuredAgentSessionCommandOutcome } from '../../../../shared/agent-session/view/structured-agent-session-composer'
import type { SessionOptionDescriptor } from '../../../../shared/native-chat/input/native-chat-session-options'
import {
  EMPTY_DISPATCHED_EFFORT_MAP,
  extractDispatchedEffortFromOptions,
  extractReportedEffortFromOptions
} from './messages/actions/native-chat-dispatched-effort-context'

function isPromiseBoolean(value: boolean | 'queued' | Promise<boolean>): value is Promise<boolean> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'then' in value &&
    typeof value.then === 'function'
  )
}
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
  const optionSnapshotRef = useRef(controller.optionSnapshot)
  optionSnapshotRef.current = controller.optionSnapshot
  const sessionIdRef = useRef(props.sessionId)
  const knownAssistantIdsRef = useRef<Set<string>>(
    new Set((controller.messages ?? []).filter((m) => m.role === 'assistant').map((m) => m.id))
  )
  const pendingSentEffortsRef = useRef<string[]>([])
  const activeTurnEffortRef = useRef<string | null>(null)
  const [effortBySession, setEffortBySession] = useState<Record<string, Record<string, string>>>({})
  const dispatchedEffortByMessageId =
    effortBySession[props.sessionId] ?? EMPTY_DISPATCHED_EFFORT_MAP

  useEffect(() => {
    if (sessionIdRef.current === props.sessionId) {
      return
    }
    sessionIdRef.current = props.sessionId
    knownAssistantIdsRef.current = new Set(
      (messagesRef.current ?? []).filter((m) => m.role === 'assistant').map((m) => m.id)
    )
    pendingSentEffortsRef.current = []
    activeTurnEffortRef.current = null
  }, [props.sessionId])

  const getPrecedingUserPrompt = useCallback(
    (messageId: string) => findPrecedingUserPrompt(messagesRef.current, messageId),
    []
  )
  const wasWorkingRef = useRef(controller.isWorking)
  const lastCompletedMsgIdRef = useRef<string | null>(null)
  useEffect(() => {
    const wasWorking = wasWorkingRef.current
    wasWorkingRef.current = controller.isWorking
    if (controller.isWorking && (!wasWorking || activeTurnEffortRef.current === null)) {
      const queuedEffort = pendingSentEffortsRef.current.shift()
      activeTurnEffortRef.current =
        queuedEffort ?? extractReportedEffortFromOptions(optionSnapshotRef.current)
    }

    const newBindings: [string, string][] = []
    for (const item of messagesRef.current) {
      if (item.role !== 'assistant' || knownAssistantIdsRef.current.has(item.id)) {
        continue
      }
      knownAssistantIdsRef.current.add(item.id)
      const boundEffort =
        activeTurnEffortRef.current ?? pendingSentEffortsRef.current.shift() ?? null
      if (boundEffort) {
        newBindings.push([item.id, boundEffort])
      }
    }
    if (newBindings.length > 0) {
      const sid = props.sessionId
      setEffortBySession((prev) => {
        const curSession = prev[sid] ?? {}
        let changed = false
        const nextSession = { ...curSession }
        for (const [id, effort] of newBindings) {
          if (!(id in nextSession)) {
            nextSession[id] = effort
            changed = true
          }
        }
        return changed ? { ...prev, [sid]: nextSession } : prev
      })
    }

    if (!wasWorking || controller.isWorking) {
      return
    }
    activeTurnEffortRef.current = null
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
  }, [
    controller.isWorking,
    controller.messages,
    onAssistantTurnCompleted,
    onTurnEnded,
    props.sessionId
  ])
  const contextUsage = useMemo(
    () => (controller.contextUsage ? summarizeContextUsage(controller.contextUsage) : null),
    [controller.contextUsage]
  )
  const sendText = useCallback(
    (text: string) => {
      const capturedEffort = extractDispatchedEffortFromOptions(optionSnapshotRef.current)
      const outcome = transport.send(text, [])
      if (capturedEffort) {
        if (isPromiseBoolean(outcome)) {
          pendingSentEffortsRef.current.push(capturedEffort)
          return outcome.then(
            (accepted) => {
              if (!accepted) {
                const idx = pendingSentEffortsRef.current.lastIndexOf(capturedEffort)
                if (idx !== -1) {
                  pendingSentEffortsRef.current.splice(idx, 1)
                }
              }
              return accepted
            },
            (err) => {
              const idx = pendingSentEffortsRef.current.lastIndexOf(capturedEffort)
              if (idx !== -1) {
                pendingSentEffortsRef.current.splice(idx, 1)
              }
              throw err
            }
          )
        }
        if (outcome) {
          pendingSentEffortsRef.current.push(capturedEffort)
        }
      }
      return outcome
    },
    [transport]
  )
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
      dispatchedEffortByMessageId,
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
    dispatchedEffortByMessageId,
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
