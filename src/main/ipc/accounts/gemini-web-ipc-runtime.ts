import { randomUUID } from 'node:crypto'
import type * as BT from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { GeminiWebUsageService } from '../../gemini/web/usage-service'
import type { GeminiWebBridgeEngine } from '../../gemini/web/web-engine'
import * as EM from './gemini-web-ipc-event-mapper'
import * as G from './gemini-web-ipc-gesture'
import * as M from './gemini-web-ipc-mapper'

export type WebAdapterSendParams = {
  sessionId: string
  text: string
  gestureToken: string
  windowVisible: boolean
  senderId?: number
  expectedAnchor?: BT.GeminiDesktopSessionAnchor | null
  expectedUiMode?: BT.GeminiDesktopUiMode
  attachments?: readonly string[]
}

export function subscribeWebAdapterEngineEvents(deps: {
  engine: Pick<GeminiWebBridgeEngine, 'subscribe'>
  usageService: GeminiWebUsageService
  eventBuffer: ReturnType<typeof EM.createRequestEventBuffer>
  getLastHealth: () => BT.GeminiDesktopHealthReport | null
  platform: string
  now: () => number
  syncUsageAccountHint: (hint?: string | null) => void
}): () => void {
  return deps.engine.subscribe((ev) => {
    if (ev.type === 'rate_limit_banner') {
      if (!deps.usageService.canAcceptAccountHint(ev.accountHint)) {
        return
      }
      if (ev.accountHint && deps.usageService.getAccountKey() === 'default') {
        deps.syncUsageAccountHint(ev.accountHint)
      }
      deps.usageService.recordRateLimitBanner({
        ...ev,
        ...(ev.accountHint ? { accountKey: ev.accountHint } : {})
      })
      return
    }
    if (ev.type === 'safety_wall' && ev.error.code === 'auth_wall') {
      deps.usageService.invalidateCurrentAccount({ resetBinding: true })
    }
    const mapped = EM.mapWebEngineEventToDesktopEvent(ev, {
      lastHealth: deps.getLastHealth(),
      platform: deps.platform,
      nowMs: deps.now()
    })
    if (mapped) {
      const explicitReqId =
        'requestId' in ev && typeof ev.requestId === 'string' ? ev.requestId : undefined
      deps.eventBuffer.emit(mapped, explicitReqId)
    }
  })
}

export async function executeWebAdapterSend(
  deps: {
    engine: GeminiWebBridgeEngine
    usageService: GeminiWebUsageService
    gestures: G.GeminiWebGestureStore
    eventBuffer: ReturnType<typeof EM.createRequestEventBuffer>
    pendingCompletions: Set<Promise<void>>
    now: () => number
    isDisposed: () => boolean
    getTurnFlags: () => { deepResearchEnabled: boolean; currentMode: BT.GeminiDesktopUiMode }
  },
  params: WebAdapterSendParams
): Promise<BT.GeminiDesktopSendResult> {
  const quotaNow = M.buildWebQuotaSnapshot(await deps.engine.getStatus(), deps.now())
  const blocked = G.checkSendGestureGate(deps.gestures, params, quotaNow)
  if (blocked) {
    return blocked
  }
  const requestId = randomUUID()
  deps.eventBuffer.begin(requestId, params.sessionId)
  deps.usageService.notifySendStarted()
  let handedOff = false
  try {
    const started = await deps.engine.startSendMessage({
      requestId,
      sessionId: params.sessionId,
      text: params.text,
      expectedAnchor: params.expectedAnchor,
      expectedMode: params.expectedUiMode,
      attachments: params.attachments?.length ? params.attachments : undefined
    })
    if (!started.ok) {
      deps.eventBuffer.discard(requestId)
      const nowMs = deps.now()
      const quota = M.buildWebQuotaSnapshot(await deps.engine.getStatus(), nowMs)
      return EM.mapWebSendOutcome(params.sessionId, started, quota, nowMs).result
    }
    const quota: BT.GeminiDesktopQuotaSnapshot = { ...quotaNow, inFlight: true }
    const track = EM.trackWebSendCompletion({
      completion: started.completion,
      sessionId: params.sessionId,
      requestId: started.requestId,
      attachments: params.attachments,
      expectedUiMode: params.expectedUiMode,
      isDisposed: deps.isDisposed,
      getStatus: () => deps.engine.getStatus(),
      buildQuota: M.buildWebQuotaSnapshot,
      now: deps.now,
      getTurnFlags: deps.getTurnFlags,
      onEvent: (ev) => deps.eventBuffer.emit(ev, started.requestId),
      onSendEnded: () => {
        deps.usageService.notifySendEnded()
        deps.pendingCompletions.delete(track)
      },
      onTurnCompleted: (highCost) => {
        void deps.usageService.recordTurnCompleted({ highCost })
      }
    })
    deps.pendingCompletions.add(track)
    handedOff = true
    deps.eventBuffer.flushNextTick(started.requestId)
    return {
      ok: true,
      requestId: started.requestId,
      sessionId: started.sessionId,
      anchor: started.anchor,
      clearDraft: true,
      quota
    }
  } finally {
    if (!handedOff) {
      deps.eventBuffer.discard(requestId)
      deps.usageService.notifySendEnded()
    }
  }
}
