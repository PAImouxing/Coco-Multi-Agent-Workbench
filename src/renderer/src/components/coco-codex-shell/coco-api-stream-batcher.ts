export type CocoActiveApiStream = {
  requestId: string
  sessionId: string
  agentId: string
  tokenId: string
  modelId: string
  text: string
  reasoning: string
  startedAt: number
  firstTextAt?: number
}

export type SendApiDirectPromptInput = {
  sessionId: string
  agentId: string
  tokenId: string
  modelId: string
  expectedEndpointFingerprint: string
  prompt: string
  reasoningEffort?: string
  historyMessages: readonly {
    id: string
    role: 'user' | 'assistant'
    content: string
    error?: string
  }[]
}

/** Bounded FIFO ring set remembering settled request IDs to ignore late SSE frames. */
export function createSettledRequestRing(maxIds = 64) {
  const ids: string[] = []
  const set = new Set<string>()
  return {
    has: (id: string): boolean => set.has(id),
    mark: (id: string): void => {
      if (set.has(id)) {
        return
      }
      set.add(id)
      ids.push(id)
      while (ids.length > maxIds) {
        const oldest = ids.shift()
        if (oldest) {
          set.delete(oldest)
        }
      }
    },
    clear: (): void => {
      ids.length = 0
      set.clear()
    }
  }
}

/**
 * Per-animation-frame render batcher for high-frequency API SSE chunks.
 * Why: keeps first non-whitespace chunks painting immediately while collapsing
 * dozens of subsequent same-frame chunks into a single React state commit per frame.
 */
export function createApiStreamRenderBatcher(onFlush: (sessionIds: readonly string[]) => void) {
  const dirtySessions = new Set<string>()
  let pendingFrameId: number | null = null

  const cancel = (): void => {
    if (pendingFrameId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(pendingFrameId)
    }
    pendingFrameId = null
    dirtySessions.clear()
  }

  const flush = (): void => {
    pendingFrameId = null
    if (dirtySessions.size === 0) {
      return
    }
    const batch = [...dirtySessions]
    dirtySessions.clear()
    onFlush(batch)
  }

  const clearSession = (sessionId: string): void => {
    dirtySessions.delete(sessionId)
    if (dirtySessions.size === 0) {
      cancel()
    }
  }

  const schedule = (sessionId: string): void => {
    if (typeof globalThis.requestAnimationFrame !== 'function') {
      dirtySessions.add(sessionId)
      flush()
      return
    }
    dirtySessions.add(sessionId)
    if (pendingFrameId === null) {
      pendingFrameId = globalThis.requestAnimationFrame(flush)
    }
  }

  return { schedule, clearSession, cancel }
}

/** Syncs buffered live streams into the render-facing snapshot map for the given session IDs. */
export function mergeFlushedRenderedStreams(
  streamsBySession: Readonly<Record<string, CocoActiveApiStream>>,
  renderedStreamsBySession: Readonly<Record<string, CocoActiveApiStream>>,
  sessionIds: readonly string[]
): Record<string, CocoActiveApiStream> | null {
  let changed = false
  const nextRendered = { ...renderedStreamsBySession }
  for (const sessionId of sessionIds) {
    const live = streamsBySession[sessionId]
    if (!live) {
      if (sessionId in nextRendered) {
        delete nextRendered[sessionId]
        changed = true
      }
      continue
    }
    if (nextRendered[sessionId] !== live) {
      nextRendered[sessionId] = live
      changed = true
    }
  }
  return changed ? nextRendered : null
}

/** Removes an active stream from live, rendered, and request-lookup maps cleanly. */
export function removeStreamFromMaps(
  state: {
    streamsBySession: Readonly<Record<string, CocoActiveApiStream>>
    renderedStreamsBySession: Readonly<Record<string, CocoActiveApiStream>>
    requestToSession: Readonly<Record<string, string>>
  },
  sessionId: string,
  requestId: string
): {
  streamsBySession: Record<string, CocoActiveApiStream>
  renderedStreamsBySession: Record<string, CocoActiveApiStream>
  requestToSession: Record<string, string>
} {
  const streamsBySession = { ...state.streamsBySession }
  delete streamsBySession[sessionId]
  const renderedStreamsBySession = { ...state.renderedStreamsBySession }
  delete renderedStreamsBySession[sessionId]
  const requestToSession = { ...state.requestToSession }
  delete requestToSession[requestId]
  return { streamsBySession, renderedStreamsBySession, requestToSession }
}
