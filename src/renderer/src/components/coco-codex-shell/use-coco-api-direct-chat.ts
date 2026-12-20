import { useEffect } from 'react'
import { create } from 'zustand'
import type { CustomApiChatStreamEvent } from '../../../../shared/api-tokens/custom-api-tokens'
import { buildApiDirectChatHistory } from './coco-api-direct-dispatch'
import {
  createApiStreamRenderBatcher,
  createSettledRequestRing,
  mergeFlushedRenderedStreams,
  removeStreamFromMaps,
  type CocoActiveApiStream,
  type SendApiDirectPromptInput
} from './coco-api-stream-batcher'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export { buildApiDirectChatHistory, type CocoActiveApiStream, type SendApiDirectPromptInput }

type ApiDirectChatState = {
  streamsBySession: Record<string, CocoActiveApiStream>
  /** Render-facing snapshot: first non-empty chunk paints synchronously; subsequent chunks batch per animation frame. */
  renderedStreamsBySession: Record<string, CocoActiveApiStream>
  requestToSession: Record<string, string>
  resetForTests: () => void
}

let requestSeq = 0
let listenerRefCount = 0
let unsubscribeStreamListener: (() => void) | null = null
const settledRequests = createSettledRequestRing(64)
const renderBatcher = createApiStreamRenderBatcher((sessionIds) => {
  useCocoApiDirectChatStore.setState((s) => {
    const nextRendered = mergeFlushedRenderedStreams(
      s.streamsBySession,
      s.renderedStreamsBySession,
      sessionIds
    )
    return nextRendered ? { renderedStreamsBySession: nextRendered } : s
  })
})

export const useCocoApiDirectChatStore = create<ApiDirectChatState>((set) => ({
  streamsBySession: {},
  renderedStreamsBySession: {},
  requestToSession: {},
  resetForTests: () => {
    requestSeq = 0
    settledRequests.clear()
    renderBatcher.cancel()
    unsubscribeStreamListener?.()
    unsubscribeStreamListener = null
    listenerRefCount = 0
    set({ streamsBySession: {}, renderedStreamsBySession: {}, requestToSession: {} })
  }
}))

function detachActiveStream(requestId: string): CocoActiveApiStream | null {
  const state = useCocoApiDirectChatStore.getState()
  const sessionId = state.requestToSession[requestId]
  if (!sessionId) {
    return null
  }
  const stream = state.streamsBySession[sessionId]
  if (!stream || stream.requestId !== requestId) {
    return null
  }
  renderBatcher.clearSession(sessionId)
  useCocoApiDirectChatStore.setState(removeStreamFromMaps(state, sessionId, requestId))
  return stream
}

function appendStreamChunk(
  sessionId: string,
  requestId: string,
  field: 'text' | 'reasoning',
  chunk: string
): void {
  if (!chunk) {
    return
  }
  let shouldScheduleBatch = false
  useCocoApiDirectChatStore.setState((s) => {
    const cur = s.streamsBySession[sessionId]
    if (!cur || cur.requestId !== requestId) {
      return s
    }
    const nextValue = cur[field] + chunk
    const isFirstVisibleForField = cur[field].trim().length === 0 && nextValue.trim().length > 0
    const nextStream: CocoActiveApiStream = {
      ...cur,
      [field]: nextValue,
      ...(field === 'text' && cur.firstTextAt === undefined && isFirstVisibleForField
        ? { firstTextAt: Date.now() }
        : {})
    }
    const nextStreamsBySession = {
      ...s.streamsBySession,
      [sessionId]: nextStream
    }
    // Paint the first non-whitespace text or reasoning chunk immediately; batch subsequent chunks per rAF.
    if (isFirstVisibleForField) {
      renderBatcher.clearSession(sessionId)
      return {
        streamsBySession: nextStreamsBySession,
        renderedStreamsBySession: {
          ...s.renderedStreamsBySession,
          [sessionId]: nextStream
        }
      }
    }
    shouldScheduleBatch = true
    return { streamsBySession: nextStreamsBySession }
  })
  if (shouldScheduleBatch) {
    renderBatcher.schedule(sessionId)
  }
}

function persistSettledStream(settled: CocoActiveApiStream, error?: string): void {
  if (!error && !settled.text.trim() && !settled.reasoning.trim()) {
    return
  }
  useCocoCodexShellStore.getState().appendAssistantMessage(settled.sessionId, {
    content: settled.text,
    reasoning: settled.reasoning || undefined,
    ...(error ? { error } : {}),
    agentId: settled.agentId,
    model: settled.modelId
  })
}

export function handleCustomApiChatStreamEvent(event: CustomApiChatStreamEvent): void {
  const { requestId } = event
  if (!requestId || settledRequests.has(requestId)) {
    return
  }
  const state = useCocoApiDirectChatStore.getState()
  const sessionId = state.requestToSession[requestId]
  const stream = sessionId ? state.streamsBySession[sessionId] : undefined
  if (!sessionId || !stream || stream.requestId !== requestId) {
    return
  }
  if (event.type === 'delta') {
    appendStreamChunk(sessionId, requestId, 'text', event.text)
    return
  }
  if (event.type === 'reasoning') {
    appendStreamChunk(sessionId, requestId, 'reasoning', event.text)
    return
  }
  settledRequests.mark(requestId)
  const settled = detachActiveStream(requestId)
  if (!settled) {
    return
  }
  if (event.type === 'error') {
    persistSettledStream(settled, event.error || '上游 API 流式响应失败。')
    return
  }
  if (event.type === 'done') {
    if (!settled.text.trim() && !settled.reasoning.trim()) {
      persistSettledStream(settled, '上游已完成响应但未返回任何有效回复内容。')
      return
    }
    persistSettledStream(settled)
    return
  }
  if (event.type === 'aborted') {
    persistSettledStream(settled)
  }
}

export function ensureApiDirectStreamListener(): void {
  if (unsubscribeStreamListener) {
    return
  }
  const api = window.api?.customApiTokens
  if (api?.onChatStreamEvent) {
    unsubscribeStreamListener = api.onChatStreamEvent(handleCustomApiChatStreamEvent)
  }
}

export function isApiSessionStreaming(sessionId: string | null | undefined): boolean {
  if (!sessionId) {
    return false
  }
  return Boolean(useCocoApiDirectChatStore.getState().streamsBySession[sessionId])
}

export async function sendApiDirectPrompt(input: SendApiDirectPromptInput): Promise<boolean> {
  const {
    sessionId,
    agentId,
    tokenId,
    modelId,
    expectedEndpointFingerprint,
    prompt,
    historyMessages
  } = input
  const cleanTokenId = tokenId.trim()
  const cleanModelId = modelId.trim()
  const cleanFingerprint = expectedEndpointFingerprint.trim()
  if (!sessionId || !cleanTokenId || !cleanModelId || !cleanFingerprint) {
    return false
  }
  if (useCocoApiDirectChatStore.getState().streamsBySession[sessionId]) {
    return false
  }
  const api = window.api?.customApiTokens
  if (!api?.startChatStream) {
    useCocoCodexShellStore.getState().appendAssistantMessage(sessionId, {
      content: '',
      error: '当前运行环境未挂载主进程 API 流式对话通道。',
      agentId,
      model: cleanModelId
    })
    return false
  }

  ensureApiDirectStreamListener()
  const messages = buildApiDirectChatHistory(historyMessages, prompt)
  if (messages.length === 0) {
    return false
  }

  const requestId = `api-chat-${Date.now()}-${++requestSeq}`
  const nextStream: CocoActiveApiStream = {
    requestId,
    sessionId,
    agentId,
    tokenId: cleanTokenId,
    modelId: cleanModelId,
    text: '',
    reasoning: '',
    startedAt: Date.now()
  }
  useCocoApiDirectChatStore.setState((s) => ({
    streamsBySession: { ...s.streamsBySession, [sessionId]: nextStream },
    renderedStreamsBySession: { ...s.renderedStreamsBySession, [sessionId]: nextStream },
    requestToSession: { ...s.requestToSession, [requestId]: sessionId }
  }))

  const failSend = (error: string): false => {
    if (!settledRequests.has(requestId)) {
      settledRequests.mark(requestId)
      detachActiveStream(requestId)
      useCocoCodexShellStore.getState().appendAssistantMessage(sessionId, {
        content: '',
        error,
        agentId,
        model: cleanModelId
      })
    }
    return false
  }
  try {
    const res = await api.startChatStream({
      requestId,
      tokenId: cleanTokenId,
      model: cleanModelId,
      expectedEndpointFingerprint: cleanFingerprint,
      messages,
      ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {})
    })
    return res.accepted ? true : failSend(res.error || '未能发起 API 流式对话。')
  } catch (err) {
    return failSend(err instanceof Error ? err.message : '发起 API 流式对话失败。')
  }
}

function terminateActiveStream(
  sessionId: string | null | undefined,
  persistPartial: boolean
): boolean {
  const state = useCocoApiDirectChatStore.getState()
  const targetStream = sessionId
    ? state.streamsBySession[sessionId]
    : persistPartial
      ? Object.values(state.streamsBySession)[0]
      : undefined
  if (!targetStream) {
    return false
  }
  settledRequests.mark(targetStream.requestId)
  const detached = detachActiveStream(targetStream.requestId)
  if (persistPartial && detached) {
    persistSettledStream(detached)
  }
  void window.api?.customApiTokens?.cancelChatStream(targetStream.requestId).catch(() => {})
  return true
}

export const stopApiDirectChat = (sessionId?: string | null): boolean =>
  terminateActiveStream(sessionId, true)

/** 删除会话时立即取消并彻底丢弃在途流，禁止把半截回复重新落盘至 localStorage。 */
export const discardApiDirectChat = (sessionId: string): boolean =>
  terminateActiveStream(sessionId, false)

export function useCocoApiDirectChat(activeSessionId: string | null) {
  const renderedStreamsBySession = useCocoApiDirectChatStore((s) => s.renderedStreamsBySession)

  useEffect(() => {
    listenerRefCount += 1
    ensureApiDirectStreamListener()
    return () => {
      listenerRefCount = Math.max(0, listenerRefCount - 1)
      if (listenerRefCount === 0) {
        unsubscribeStreamListener?.()
        unsubscribeStreamListener = null
      }
    }
  }, [])

  const activeApiStream = activeSessionId
    ? (renderedStreamsBySession[activeSessionId] ?? null)
    : null
  const isAnyApiStreaming = Object.keys(renderedStreamsBySession).length > 0

  return {
    activeApiStream,
    isAnyApiStreaming,
    sendApiDirectPrompt,
    stopApiDirectChat
  }
}
