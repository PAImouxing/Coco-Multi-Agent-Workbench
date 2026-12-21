import type {
  GeminiDesktopCardActionResult,
  GeminiDesktopControlActionResult,
  GeminiDesktopControlsSnapshot,
  GeminiDesktopHealthReport,
  GeminiDesktopSessionAnchor,
  GeminiDesktopStatusSnapshot,
  GeminiDesktopUiMode
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  checkBridgeCardActionConcurrency,
  executeBridgeClickCardAction,
  type BridgeClickCardActionInput
} from './coco-gemini-bridge-card-action'
import { deriveGeminiBridgeBarState } from './coco-gemini-bridge-preconditions'
import { mergeControlsIntoHealth, type ActiveBridgeRun } from './coco-gemini-bridge-state-io'
import type { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgeControlsPayload,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport-types'
import { normalizeWireControlsPayload } from './coco-gemini-bridge-wire-normalize'

export { executeBridgeClickCardAction, type BridgeClickCardActionInput }
export {
  normalizeBridgePageView,
  normalizeWireControlsPayload,
  normalizeWireInteractiveCards
} from './coco-gemini-bridge-wire-normalize'

export type BridgeControlsEngineDeps = {
  store: GeminiDesktopBridgeStore
  transport: GeminiDesktopBridgeTransport
  now: () => number
  isInFlight: () => boolean
  lastHealth: GeminiDesktopHealthReport | null
  activeRequestId?: string
  onControlsSynced?: (controls: GeminiDesktopControlsSnapshot) => Promise<void>
  getSessionAnchor?: (sessionId: string) => GeminiDesktopSessionAnchor | null
  getActiveRunForSession?: (sessionId: string) => {
    expectedInstanceId?: string
    baselineFingerprint?: string
    expectedPrompt?: string
    baselineTail?: string
  } | null
}

export type BridgeSelectModelInput = {
  expectedProcessInstanceId?: string
  modelLabel?: string
  modelTier?: string
  thinkingLevel?: string
}

export type BridgeToggleDeepResearchInput = {
  expectedProcessInstanceId?: string
  desiredEnabled?: boolean
}

export type BridgeSetModeInput = {
  expectedProcessInstanceId?: string
  mode: GeminiDesktopUiMode
}

type ControlPreconditionError = { ok: false; code: string; message: string }

function isLastHealthBlockedForControls(health: GeminiDesktopHealthReport | null): boolean {
  return Boolean(
    health &&
    (health.pageView === 'non_chat_page' ||
      health.safetyState === 'captcha' ||
      health.safetyState === 'auth_wall' ||
      health.safetyState === 'rate_limited')
  )
}

async function checkControlActionPreconditions(
  deps: BridgeControlsEngineDeps
): Promise<ControlPreconditionError | null> {
  const state = await deps.store.load(deps.now(), { activeRequestId: deps.activeRequestId })
  if (!state.consent.accepted) {
    return { ok: false, code: 'consent_required', message: '请先同意桌面端桥接风险知情说明。' }
  }
  if (deps.isInFlight()) {
    return {
      ok: false,
      code: 'single_flight_busy',
      message: '桌面端桥接正在发送或读取回复（全应用单飞锁定），请等待完成后再操作控件。'
    }
  }
  if (state.circuit.tripped) {
    return {
      ok: false,
      code: 'circuit_tripped',
      message: state.circuit.message || '桌面端桥接当前处于安全熔断状态，请先完成连接体检恢复。'
    }
  }
  if (isLastHealthBlockedForControls(deps.lastHealth)) {
    return {
      ok: false,
      code: 'safety_or_mode_blocked',
      message: '当前桌面端处于非交互页或安全拦截墙状态，禁止操作控件。'
    }
  }
  return null
}

export async function buildGeminiBridgeStatusSnapshot(params: {
  platform: NodeJS.Platform
  store: GeminiDesktopBridgeStore
  now: number
  inFlight: boolean
  activeRequestId?: string
  lastHealth: GeminiDesktopHealthReport | null
}): Promise<GeminiDesktopStatusSnapshot> {
  const { platform, store, now, inFlight, activeRequestId, lastHealth } = params
  const state = await store.load(now, { activeRequestId })
  const quota = await store.getQuotaSnapshot(now, inFlight, { activeRequestId })
  return {
    platform,
    consent: state.consent,
    quota,
    circuit: state.circuit,
    lastHealth,
    barState: deriveGeminiBridgeBarState({
      consentAccepted: state.consent.accepted,
      quota,
      circuit: state.circuit,
      lastHealth
    }),
    unknownSendSessionIds: [...state.unknownSendSessionIds],
    frozenSessions: { ...state.frozenSessions }
  }
}

async function runBridgeControlCall(
  deps: BridgeControlsEngineDeps,
  unsupportedMessage: string,
  failureCode: string,
  invoke: (() => Promise<BridgeControlsPayload>) | null
): Promise<GeminiDesktopControlActionResult> {
  const preErr = await checkControlActionPreconditions(deps)
  if (preErr) {
    return preErr
  }
  if (!invoke) {
    return { ok: false, code: 'unsupported', message: unsupportedMessage }
  }
  try {
    const normalized = normalizeWireControlsPayload(await invoke())
    if (normalized.ok && deps.onControlsSynced) {
      await deps.onControlsSynced(normalized.controls)
    }
    return normalized
  } catch (error) {
    return {
      ok: false,
      code: failureCode,
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

export const executeBridgeListControls = (deps: BridgeControlsEngineDeps, id?: string) =>
  runBridgeControlCall(
    deps,
    '当前桥接传输层不支持控件查询。',
    'controls_query_failed',
    deps.transport.listControls
      ? () => deps.transport.listControls!(id ? { expectedProcessInstanceId: id } : undefined)
      : null
  )

export const executeBridgeSelectModel = (
  deps: BridgeControlsEngineDeps,
  params: BridgeSelectModelInput
) =>
  runBridgeControlCall(
    deps,
    '当前桥接传输层不支持切换模型。',
    'select_model_failed',
    deps.transport.selectModel ? () => deps.transport.selectModel!(params) : null
  )

export const executeBridgeToggleDeepResearch = (
  deps: BridgeControlsEngineDeps,
  params: BridgeToggleDeepResearchInput
) =>
  runBridgeControlCall(
    deps,
    '当前桥接传输层不支持切换 Deep research。',
    'toggle_deep_research_failed',
    deps.transport.toggleDeepResearch ? () => deps.transport.toggleDeepResearch!(params) : null
  )

export const executeBridgeSetMode = (deps: BridgeControlsEngineDeps, params: BridgeSetModeInput) =>
  runBridgeControlCall(
    deps,
    '当前桥接传输层不支持切换对话/工作模式。',
    'set_mode_failed',
    deps.transport.setMode ? () => deps.transport.setMode!(params) : null
  )

export type BridgeControlsControllerHost = {
  store: GeminiDesktopBridgeStore
  transport: GeminiDesktopBridgeTransport
  now: () => number
  getState: () => {
    sendLockHeld: boolean
    controlLockHeld: boolean
    activeRun: ActiveBridgeRun | null
    lastHealth: GeminiDesktopHealthReport | null
  }
  setControlLockHeld: (held: boolean) => void
  getSessionAnchor: (sessionId: string) => GeminiDesktopSessionAnchor | null
  onHealthUpdated: (nextHealth: GeminiDesktopHealthReport) => Promise<void>
}

export type BridgeControlsController = {
  listControls: (id?: string) => Promise<GeminiDesktopControlActionResult>
  selectModel: (p: BridgeSelectModelInput) => Promise<GeminiDesktopControlActionResult>
  toggleDeepResearch: (
    p: BridgeToggleDeepResearchInput
  ) => Promise<GeminiDesktopControlActionResult>
  setMode: (p: BridgeSetModeInput) => Promise<GeminiDesktopControlActionResult>
  clickCardAction: (p: BridgeClickCardActionInput) => Promise<GeminiDesktopCardActionResult>
}

export function createBridgeControlsController(
  host: BridgeControlsControllerHost
): BridgeControlsController {
  const buildDeps = (
    onDeferredHealth?: (h: GeminiDesktopHealthReport) => void
  ): BridgeControlsEngineDeps => {
    const state = host.getState()
    return {
      store: host.store,
      transport: host.transport,
      now: host.now,
      // Reflect live send/run state inside the lock so a control call does not self-block on controlLockHeld.
      isInFlight: () => {
        const live = host.getState()
        return live.sendLockHeld || live.activeRun !== null
      },
      lastHealth: state.lastHealth,
      activeRequestId: state.activeRun?.requestId,
      getSessionAnchor: host.getSessionAnchor,
      getActiveRunForSession: (sessionId) => {
        const run = host.getState().activeRun
        return !run || run.sessionId !== sessionId
          ? null
          : {
              expectedInstanceId: run.expectedInstanceId,
              baselineFingerprint: run.baselineFingerprint,
              expectedPrompt: run.expectedPrompt,
              baselineTail: run.baselineTail
            }
      },
      onControlsSynced: async (controls) => {
        const nextHealth = mergeControlsIntoHealth(host.getState().lastHealth, controls, host.now())
        if (!nextHealth) {
          return
        }
        await (onDeferredHealth
          ? Promise.resolve(onDeferredHealth(nextHealth))
          : host.onHealthUpdated(nextHealth))
      }
    }
  }

  const runWithControlLock = async <T>(
    fn: (deps: BridgeControlsEngineDeps) => Promise<T>
  ): Promise<T | { ok: false; code: 'single_flight_busy'; message: string }> => {
    // Synchronously acquire control lock before any await to close async race windows with sendMessage.
    const state = host.getState()
    if (state.sendLockHeld || state.controlLockHeld || state.activeRun !== null) {
      return {
        ok: false,
        code: 'single_flight_busy',
        message: '桌面端桥接正在发送或读取回复（全应用单飞锁定），请等待完成后再操作控件。'
      }
    }
    let pendingHealth: GeminiDesktopHealthReport | null = null
    host.setControlLockHeld(true)
    let result: T
    try {
      result = await fn(buildDeps((nextHealth) => (pendingHealth = nextHealth)))
    } finally {
      host.setControlLockHeld(false)
    }
    // Emit status update strictly after releasing controlLockHeld so renderer snapshots never stick at inFlight=true.
    if (pendingHealth) {
      await host.onHealthUpdated(pendingHealth)
    }
    return result
  }

  return {
    listControls: (id) => runWithControlLock((deps) => executeBridgeListControls(deps, id)),
    selectModel: (p) => runWithControlLock((deps) => executeBridgeSelectModel(deps, p)),
    toggleDeepResearch: (p) =>
      runWithControlLock((deps) => executeBridgeToggleDeepResearch(deps, p)),
    setMode: (p) => runWithControlLock((deps) => executeBridgeSetMode(deps, p)),
    clickCardAction: async (p) => {
      const blocked = checkBridgeCardActionConcurrency(host.getState(), p.sessionId)
      if (blocked) {
        return blocked
      }
      host.setControlLockHeld(true)
      try {
        return await executeBridgeClickCardAction(buildDeps(), p)
      } finally {
        host.setControlLockHeld(false)
      }
    }
  }
}
