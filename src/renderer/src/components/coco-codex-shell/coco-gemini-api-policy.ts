import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import { buildTokenEndpointFingerprint } from './coco-api-tokens-client'
import type { CocoRecentSession } from './coco-codex-shell-types'

export type CocoGeminiChannel = 'cli' | 'api' | 'desktop-bridge'

export function normalizeCocoGeminiChannel(raw: unknown): CocoGeminiChannel {
  if (raw === 'cli' || raw === 'api' || raw === 'desktop-bridge') {
    return raw
  }
  return 'api'
}

const OFFICIAL_GEMINI_HOST = 'generativelanguage.googleapis.com'
const OFFICIAL_GEMINI_PATHS = new Set(['', '/v1', '/v1beta', '/v1alpha'])

export function isOfficialGoogleGeminiToken(token: CustomApiTokenSummary): boolean {
  if (!token.enabled || token.provider !== 'google') {
    return false
  }
  const rawBaseUrl = token.baseUrl.trim()
  if (rawBaseUrl.length === 0) {
    return true
  }
  try {
    const parsed = new URL(rawBaseUrl)
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== OFFICIAL_GEMINI_HOST ||
      (parsed.port !== '' && parsed.port !== '443') ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      return false
    }
    const normalizedPath = parsed.pathname.replace(/\/+$/, '')
    return OFFICIAL_GEMINI_PATHS.has(normalizedPath)
  } catch {
    return false
  }
}

function pickPreferredToken(
  candidates: readonly CustomApiTokenSummary[]
): CustomApiTokenSummary | null {
  if (candidates.length === 0) {
    return null
  }
  const withDefaultModel = candidates.filter((item) => item.defaultModel.trim().length > 0)
  const pool = withDefaultModel.length > 0 ? withDefaultModel : candidates
  let best = pool[0]
  for (let index = 1; index < pool.length; index += 1) {
    const current = pool[index]
    if (current.updatedAt > best.updatedAt) {
      best = current
    }
  }
  return best
}

export function findActiveGeminiApiToken(
  tokens: readonly CustomApiTokenSummary[]
): CustomApiTokenSummary | null {
  // Why: Google Gemini official API channel must never silently fall back to third-party or name-matched proxies.
  return pickPreferredToken(tokens.filter(isOfficialGoogleGeminiToken))
}

export function parseGeminiApiAccountTokenId(accountRef?: string | null): string | null {
  if (typeof accountRef !== 'string' || !accountRef.startsWith('api:')) {
    return null
  }
  const id = accountRef.slice(4).trim()
  return id.length > 0 ? id : null
}

export type GeminiIsolationSessionLike = Pick<
  CocoRecentSession,
  'id' | 'agentId' | 'nativeTabId' | 'vaultSessionId'
> & {
  geminiChannel?: CocoGeminiChannel
  geminiAccountRef?: string
  apiEndpointFingerprint?: string
}

function sessionHasHistory(
  activeSession: GeminiIsolationSessionLike | null,
  messageCount: number
): boolean {
  return (
    messageCount > 0 ||
    Boolean(activeSession?.nativeTabId) ||
    Boolean(activeSession?.vaultSessionId)
  )
}

export function resolveGeminiSessionApiToken(params: {
  activeSession: GeminiIsolationSessionLike | null
  apiTokens: readonly CustomApiTokenSummary[]
  messageCount?: number
}): CustomApiTokenSummary | null {
  const { activeSession, apiTokens, messageCount = 0 } = params
  const hasHistory = sessionHasHistory(activeSession, messageCount)
  if (activeSession && activeSession.agentId === 'gemini') {
    // Why: sessions explicitly bound to a non-API channel (even with 0 messages) must never resolve an API token.
    if (activeSession.geminiChannel && activeSession.geminiChannel !== 'api') {
      return null
    }
    const boundTokenId = parseGeminiApiAccountTokenId(activeSession.geminiAccountRef)
    if (hasHistory) {
      if (activeSession.geminiChannel !== 'api' || !boundTokenId) {
        return null
      }
      const boundToken = apiTokens.find((item) => item.id === boundTokenId) ?? null
      if (!boundToken || !isOfficialGoogleGeminiToken(boundToken)) {
        return null
      }
      if (
        activeSession.apiEndpointFingerprint &&
        buildTokenEndpointFingerprint(boundToken) !== activeSession.apiEndpointFingerprint
      ) {
        return null
      }
      return boundToken
    }
    if (boundTokenId) {
      const boundToken = apiTokens.find((item) => item.id === boundTokenId) ?? null
      if (boundToken && isOfficialGoogleGeminiToken(boundToken)) {
        return boundToken
      }
    }
  }
  return findActiveGeminiApiToken(apiTokens)
}

export type GeminiSessionIsolationReason =
  | 'cli-channel-removed'
  | 'legacy-unknown-channel'
  | 'channel-mismatch'
  | 'account-mismatch-or-unavailable'
  | 'desktop-bridge-wave2-locked'

export type GeminiSessionIsolationState = {
  readonly: true
  reason: GeminiSessionIsolationReason
  activeChannel: CocoGeminiChannel
  sessionChannel?: CocoGeminiChannel
} | null

export function resolveGeminiSessionIsolation(params: {
  currentAgentId: string | null | undefined
  activeChannel: CocoGeminiChannel
  activeSession: GeminiIsolationSessionLike | null
  messageCount: number
  apiTokens?: readonly CustomApiTokenSummary[]
}): GeminiSessionIsolationState {
  const { currentAgentId, activeChannel, activeSession, messageCount, apiTokens } = params

  if (currentAgentId !== 'gemini') {
    return null
  }

  if (activeChannel === 'cli') {
    return {
      readonly: true,
      reason: 'cli-channel-removed',
      activeChannel: 'cli',
      ...(activeSession?.geminiChannel ? { sessionChannel: activeSession.geminiChannel } : {})
    }
  }

  const hasHistory = sessionHasHistory(activeSession, messageCount)

  // Why: any session explicitly bound to a legacy/removed channel stays strictly readonly regardless of message count.
  if (
    activeSession &&
    activeSession.agentId === 'gemini' &&
    activeSession.geminiChannel === 'cli'
  ) {
    return {
      readonly: true,
      reason: 'cli-channel-removed',
      activeChannel,
      sessionChannel: 'cli'
    }
  }

  if (activeChannel === 'desktop-bridge') {
    return {
      readonly: true,
      reason: 'desktop-bridge-wave2-locked',
      activeChannel,
      ...(activeSession?.geminiChannel ? { sessionChannel: activeSession.geminiChannel } : {})
    }
  }

  if (
    activeSession &&
    activeSession.agentId === 'gemini' &&
    activeSession.geminiChannel &&
    activeSession.geminiChannel !== activeChannel
  ) {
    return {
      readonly: true,
      reason: 'channel-mismatch',
      activeChannel,
      sessionChannel: activeSession.geminiChannel
    }
  }

  if (activeSession && activeSession.agentId === 'gemini' && hasHistory) {
    if (!activeSession.geminiChannel) {
      return {
        readonly: true,
        reason: 'legacy-unknown-channel',
        activeChannel
      }
    }
    if (activeSession.geminiChannel !== activeChannel) {
      return {
        readonly: true,
        reason: 'channel-mismatch',
        activeChannel,
        sessionChannel: activeSession.geminiChannel
      }
    }
    if (activeChannel === 'api') {
      const boundTokenId = parseGeminiApiAccountTokenId(activeSession.geminiAccountRef)
      if (!boundTokenId) {
        return {
          readonly: true,
          reason: 'account-mismatch-or-unavailable',
          activeChannel,
          sessionChannel: 'api'
        }
      }
      if (apiTokens !== undefined) {
        const boundToken = apiTokens.find((item) => item.id === boundTokenId) ?? null
        if (
          !boundToken ||
          !isOfficialGoogleGeminiToken(boundToken) ||
          (activeSession.apiEndpointFingerprint &&
            buildTokenEndpointFingerprint(boundToken) !== activeSession.apiEndpointFingerprint)
        ) {
          return {
            readonly: true,
            reason: 'account-mismatch-or-unavailable',
            activeChannel,
            sessionChannel: 'api'
          }
        }
      }
    }
  }

  return null
}

export function resolveGeminiRecordMessageMeta(params: {
  agentId: string
  geminiChannel: CocoGeminiChannel
  activeSession: CocoRecentSession | null
  existingHistoryCount: number
  apiTokens: readonly CustomApiTokenSummary[]
}):
  | { blocked: true }
  | {
      blocked: false
      isGeminiApi: boolean
      geminiChannel?: CocoGeminiChannel
      geminiAccountRef?: string
      geminiApiToken: CustomApiTokenSummary | null
    } {
  if (params.agentId !== 'gemini') {
    return { blocked: false, isGeminiApi: false, geminiApiToken: null }
  }
  if (params.geminiChannel === 'cli' || params.geminiChannel === 'desktop-bridge') {
    return { blocked: true }
  }
  if (
    resolveGeminiSessionIsolation({
      currentAgentId: params.agentId,
      activeChannel: params.geminiChannel,
      activeSession: params.activeSession,
      messageCount: params.existingHistoryCount,
      apiTokens: params.apiTokens
    })
  ) {
    return { blocked: true }
  }
  const geminiApiToken = resolveGeminiSessionApiToken({
    activeSession: params.activeSession,
    apiTokens: params.apiTokens,
    messageCount: params.existingHistoryCount
  })
  if (!geminiApiToken) {
    return { blocked: true }
  }
  return {
    blocked: false,
    isGeminiApi: true,
    geminiChannel: 'api',
    geminiAccountRef: `api:${geminiApiToken.id}`,
    geminiApiToken
  }
}
