import type { GeminiWebAttachmentStore } from './attachment-store'
import type {
  LaunchGeminiWebBrowserHostOptions,
  LaunchGeminiWebBrowserHostResult
} from './browser-host'
import type { GeminiWebMappedError } from './web-errors'
import type { GeminiWebPersistedState, GeminiWebStateStore } from './web-store'
import type { GeminiWebEnvelope } from './ws-protocol'

export type GeminiWebMode = 'chat' | 'task'
export type GeminiWebStreamFinishReason =
  | 'completed'
  | 'first_token_timeout'
  | 'idle_timeout'
  | 'total_timeout'
  | 'stopped'
export type GeminiWebConnectionState = 'connected' | 'generating' | 'stalled' | 'error'
export type GeminiWebSourceItem = { title: string; url: string }
export type GeminiWebControlOption = { id: string; label: string; selected?: boolean }

export type GeminiWebInteractiveCardAction = {
  actionId: string
  label: string
}

export type GeminiWebInteractiveCard = {
  cardId: string
  sessionId: string
  kind: 'options' | 'research_plan' | 'single_approval'
  title: string
  actions: GeminiWebInteractiveCardAction[]
  hasCustomInput: boolean
}

export type GeminiWebGeneratedImage = {
  imageId: string
  url: string
  mimeType: string
  sizeBytes: number
}

export type GeminiWebCardClickParams = {
  cardId: string
  sessionId: string
  actionId: string
  customInputText?: string
}

export type GeminiWebCardClickResult =
  | {
      ok: true
      cardId: string
      actionId: string
      kind: GeminiWebInteractiveCard['kind']
    }
  | { ok: false; error: GeminiWebMappedError }

export type GeminiWebRecoveryResult =
  | {
      ok: true
      status: 'ready' | 'blocked'
      autoHidden: boolean
      wallCode?: string
      detail?: string
      accountHint?: string
    }
  | {
      ok: false
      status: 'browser_rejected' | 'error'
      disconnected: boolean
      error: GeminiWebMappedError
    }

export type GeminiWebTransport = {
  sendRequest: (
    type: string,
    payload?: Record<string, unknown>,
    timeoutMs?: number
  ) => Promise<GeminiWebEnvelope>
  isConnected: () => boolean
}

export type GeminiWebControlsSnapshot = {
  models: GeminiWebControlOption[]
  thinkingLevels: GeminiWebControlOption[]
  modes: GeminiWebMode[]
  deepResearchAvailable: boolean
  currentModel?: string
  currentThinkingLevel?: string
  currentMode?: GeminiWebMode
  deepResearchEnabled?: boolean
}

export type GeminiWebHealthResult =
  | {
      ok: true
      pageReady: boolean
      url?: string
      accountHint?: string
      currentModel?: string
      currentThinkingLevel?: string
      currentMode?: GeminiWebMode
      deepResearchEnabled?: boolean
      connectionState?: GeminiWebConnectionState
      isGenerating?: boolean
      models?: GeminiWebControlOption[]
      modes?: GeminiWebMode[]
      deepResearchAvailable?: boolean
      modelAvailable?: boolean
      modeAvailable?: boolean
      modelMatched?: boolean
      modeMatched?: boolean
      deepResearchMatched?: boolean
      mismatchReason?: string
      verified?: boolean
      fromCache?: boolean
    }
  | { ok: false; error: GeminiWebMappedError }

export type GeminiWebControlActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: GeminiWebMappedError }

export type InspectWebHealthOptions = {
  timeoutMs?: number
  resetCircuitOnHealthy?: boolean
  expectedModel?: string
  expectedMode?: GeminiWebMode
  expectedDeepResearch?: boolean
  forceRefresh?: boolean
  cacheTtlMs?: number
  stallThresholdMs?: number
}
export type CheckWebRecoveryOptions = {
  timeoutMs?: number
  expectedModel?: string
  expectedMode?: GeminiWebMode
  expectedDeepResearch?: boolean
}
export type VerifyWebHealthAfterRecoveryParams = CheckWebRecoveryOptions & {
  transport: GeminiWebTransport
  store: GeminiWebStateStore
  windowHelper: GeminiWebWindowControl | null
  disconnect: () => Promise<void>
  now: () => number
  timeoutMs: number
  hideWindow: (helper: GeminiWebWindowControl | null) => Promise<boolean>
}
export type SelectWebModelParams = { model?: string; thinkingLevel?: string; timeoutMs?: number }

export type ActiveWebStreamState = {
  requestId: string
  sessionId: string
  fullText: string
  thoughtSummary?: string
  sources: GeminiWebSourceItem[]
  generatedImageUrls?: string[]
  conversationId?: string
  webUrl?: string
  tabId?: number
  lastOutputAt?: number
  onSubmitted?: () => void
}

export type GeminiWebStreamEvent = {
  type: 'stream_delta' | 'stream_replace' | 'stream_done' | 'stream_incomplete'
  sessionId: string
  requestId: string
  delta?: string
  fullText: string
  thoughtSummary?: string
  sources?: GeminiWebSourceItem[]
  conversationId?: string
  webUrl?: string
  incomplete?: boolean
  finishReason?: GeminiWebStreamFinishReason
  tabId?: number
  generatedImageUrls?: string[]
}

export type GeminiWebEngineStatus = {
  connected: boolean
  inFlight: boolean
  consentAccepted: boolean
  circuitTripped: boolean
  cooldownRemainingMs: number
  state: GeminiWebPersistedState
}

export type GeminiWebEngineEvent =
  | { type: 'status'; status: GeminiWebEngineStatus }
  | GeminiWebStreamEvent
  | { type: 'safety_wall'; error: GeminiWebMappedError; sessionId?: string }
  | {
      type: 'interactive_cards'
      sessionId: string
      requestId?: string
      cards: GeminiWebInteractiveCard[]
    }
  | {
      type: 'page_recovery'
      status: 'ready' | 'blocked' | 'browser_rejected'
      autoHidden: boolean
      detail?: string
    }
  | {
      type: 'rate_limit_banner'
      text: string
      resetsAt?: number | null
      resetText?: string | null
      accountHint?: string
    }

export type GeminiWebSendResult =
  | {
      ok: true
      requestId: string
      sessionId: string
      text: string
      thoughtSummary?: string
      sources: GeminiWebSourceItem[]
      generatedImages?: GeminiWebGeneratedImage[]
      generatedImageUrls?: string[]
      conversationId?: string
      webUrl?: string
    }
  | {
      ok: false
      error: GeminiWebMappedError
      incomplete?: boolean
      finishReason?: GeminiWebStreamFinishReason
      partialText?: string
      thoughtSummary?: string
      sources?: GeminiWebSourceItem[]
      generatedImages?: GeminiWebGeneratedImage[]
      generatedImageUrls?: string[]
    }

export type GeminiWebStopResult =
  | { ok: true; confirmedStopped: true }
  | { ok: false; confirmedStopped: false; error: GeminiWebMappedError }

export type GeminiWebWindowResult = { ok: true } | { ok: false; error: GeminiWebMappedError }

export type GeminiWebEngineTransport = GeminiWebTransport & {
  subscribeEvent?: (listener: (envelope: GeminiWebEnvelope) => void) => () => void
  close?: () => Promise<void>
}

export type GeminiWebWindowControl = {
  show: () => Promise<unknown>
  hide: () => Promise<unknown>
  shutdown?: () => Promise<void>
}

export type GeminiWebBridgeEngineOptions = {
  userDataDir: string
  store?: GeminiWebStateStore
  now?: () => number
  transport?: GeminiWebEngineTransport
  windowHelper?: GeminiWebWindowControl
  hostFactory?: (
    options: LaunchGeminiWebBrowserHostOptions
  ) => Promise<LaunchGeminiWebBrowserHostResult>
  hostOptions?: Omit<LaunchGeminiWebBrowserHostOptions, 'userDataDir' | 'wsServerOptions'>
  sendTimeoutMs?: number
  stopTimeoutMs?: number
  firstTokenTimeoutMs?: number
  idleTimeoutMs?: number
  totalTimeoutMs?: number
  attachmentStore?: GeminiWebAttachmentStore
  imageCacheDir?: string
  uploadTimeoutMs?: number
  imageFetchTimeoutMs?: number
  submitAckTimeoutMs?: number
}

export type DispatchWebPromptParams = {
  transport: GeminiWebEngineTransport
  store: GeminiWebStateStore
  attachmentStore?: GeminiWebAttachmentStore
  now: () => number
  activeStream: ActiveWebStreamState | null
  requestId: string
  sessionId: string
  text: string
  textDigest: string
  attachments?: readonly string[]
  skipAttachmentUpload?: boolean
  expectedConversationId?: string
  requireNewConversation?: boolean
  forbiddenConversationIds?: readonly string[]
  expectedMode?: GeminiWebMode
  expectedTabId?: number
  tabReadyTimeoutMs?: number
  timeoutMs: number
  firstTokenTimeoutMs?: number
  idleTimeoutMs?: number
  totalTimeoutMs?: number
  uploadTimeoutMs?: number
  imageFetchTimeoutMs?: number
}

export type ConnectGeminiWebHostResult =
  | {
      ok: true
      transport: GeminiWebEngineTransport
      windowHelper: GeminiWebWindowControl
      shutdown: () => Promise<void>
    }
  | { ok: false; error: GeminiWebMappedError }
