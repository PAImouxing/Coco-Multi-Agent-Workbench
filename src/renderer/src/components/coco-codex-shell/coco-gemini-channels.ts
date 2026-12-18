import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import type { CocoAttachedFile, CocoRecentSession } from './coco-codex-shell-types'
import {
  findActiveGeminiApiToken,
  isOfficialGoogleGeminiToken,
  normalizeCocoGeminiChannel,
  parseGeminiApiAccountTokenId,
  resolveGeminiRecordMessageMeta,
  resolveGeminiSessionApiToken,
  resolveGeminiSessionIsolation,
  type CocoGeminiChannel,
  type GeminiIsolationSessionLike,
  type GeminiSessionIsolationReason,
  type GeminiSessionIsolationState
} from './coco-gemini-api-policy'

export {
  findActiveGeminiApiToken,
  isOfficialGoogleGeminiToken,
  normalizeCocoGeminiChannel,
  parseGeminiApiAccountTokenId,
  resolveGeminiRecordMessageMeta,
  resolveGeminiSessionApiToken,
  resolveGeminiSessionIsolation,
  type CocoGeminiChannel,
  type GeminiIsolationSessionLike,
  type GeminiSessionIsolationReason,
  type GeminiSessionIsolationState
}

export function resolveGeminiComposerAccountRef(params: {
  geminiChannel: CocoGeminiChannel
  activeSession?: Pick<CocoRecentSession, 'agentId' | 'geminiChannel' | 'geminiAccountRef'> | null
  apiToken?: CustomApiTokenSummary | null
}): string {
  const { geminiChannel, activeSession, apiToken } = params
  if (
    activeSession?.agentId === 'gemini' &&
    activeSession.geminiChannel === geminiChannel &&
    activeSession.geminiAccountRef?.trim()
  ) {
    return activeSession.geminiAccountRef.trim()
  }
  if (geminiChannel === 'api') {
    return apiToken ? `api:${apiToken.id}` : 'api:none'
  }
  return geminiChannel === 'desktop-bridge' ? 'desktop-bridge:local' : 'cli:local'
}

export function buildCocoComposerDraftKey(params: {
  worktreeId?: string
  sessionId: string | null
  agentId: string
  geminiChannel?: CocoGeminiChannel
  geminiAccountRef?: string | null
}): string {
  if (params.agentId !== 'gemini') {
    return JSON.stringify([params.worktreeId, params.sessionId, params.agentId])
  }
  const channel = normalizeCocoGeminiChannel(params.geminiChannel)
  const accountRef =
    params.geminiAccountRef?.trim() ||
    (channel === 'api'
      ? 'api:none'
      : channel === 'desktop-bridge'
        ? 'desktop-bridge:local'
        : 'cli:local')
  return JSON.stringify([params.worktreeId, params.sessionId, params.agentId, channel, accountRef])
}

export function buildCocoSessionScopedDraftKey(params: {
  worktreeId?: string
  sessionId: string | null
  agentId: string
  geminiChannel: CocoGeminiChannel
  activeSession?: GeminiIsolationSessionLike | null
  messageCount?: number
  apiTokens: readonly CustomApiTokenSummary[]
}): string {
  const { worktreeId, sessionId, agentId, geminiChannel, activeSession, messageCount, apiTokens } =
    params
  if (agentId !== 'gemini') {
    return buildCocoComposerDraftKey({ worktreeId, sessionId, agentId })
  }
  const apiToken =
    geminiChannel === 'api'
      ? resolveGeminiSessionApiToken({
          activeSession: activeSession ?? null,
          apiTokens,
          messageCount
        })
      : null
  return buildCocoComposerDraftKey({
    worktreeId,
    sessionId,
    agentId,
    geminiChannel,
    geminiAccountRef: resolveGeminiComposerAccountRef({ geminiChannel, activeSession, apiToken })
  })
}

export function buildLegacyGeminiCliDraftKey(params: {
  worktreeId?: string
  sessionId: string | null
}): string {
  return buildCocoComposerDraftKey({
    worktreeId: params.worktreeId,
    sessionId: params.sessionId,
    agentId: 'gemini',
    geminiChannel: 'cli',
    geminiAccountRef: 'cli:local'
  })
}

export type LegacyGeminiDraftSnapshot = {
  text: string
  files: CocoAttachedFile[]
  channel: CocoGeminiChannel
  accountRef: string
}

/** Resolves an isolated Gemini session's preserved draft by original channel, account, project, and session without trimming raw text. */
export function resolveLegacyGeminiDraft(params: {
  isolation: GeminiSessionIsolationState
  activeSession: Pick<
    CocoRecentSession,
    'id' | 'agentId' | 'worktreeId' | 'geminiChannel' | 'geminiAccountRef'
  > | null
  worktreeId?: string
  sessionId: string | null
  drafts: Readonly<Record<string, { text: string; files: CocoAttachedFile[] } | undefined>>
}): LegacyGeminiDraftSnapshot | null {
  const { isolation, activeSession, worktreeId, sessionId, drafts } = params
  if (!isolation) {
    return null
  }
  const targetChannel: CocoGeminiChannel =
    activeSession?.geminiChannel ?? isolation.sessionChannel ?? isolation.activeChannel
  const defaultAccountRef =
    targetChannel === 'desktop-bridge'
      ? 'desktop-bridge:local'
      : targetChannel === 'cli'
        ? 'cli:local'
        : 'api:none'
  const targetAccountRef = activeSession?.geminiAccountRef?.trim() || defaultAccountRef
  const effectiveWorktreeId = activeSession ? activeSession.worktreeId : worktreeId
  const candidateKeys: string[] = []
  const pushKey = (wt: string | undefined, sid: string | null): void => {
    const key = buildCocoComposerDraftKey({
      worktreeId: wt,
      sessionId: sid,
      agentId: 'gemini',
      geminiChannel: targetChannel,
      geminiAccountRef: targetAccountRef
    })
    if (!candidateKeys.includes(key)) {
      candidateKeys.push(key)
    }
  }

  pushKey(effectiveWorktreeId, sessionId)
  if (worktreeId !== effectiveWorktreeId) {
    pushKey(worktreeId, sessionId)
  }
  if (sessionId === null || isolation.activeChannel === targetChannel) {
    pushKey(effectiveWorktreeId, null)
    if (worktreeId !== effectiveWorktreeId) {
      pushKey(worktreeId, null)
    }
  }

  for (const key of candidateKeys) {
    const draft = drafts[key]
    if (draft && (draft.text.length > 0 || draft.files.length > 0)) {
      return {
        text: draft.text,
        files: draft.files,
        channel: targetChannel,
        accountRef: targetAccountRef
      }
    }
  }
  return null
}

export type CocoGeminiDesktopBridgeConsent = {
  accepted: boolean
  acceptedAt?: number
  version: string
}

export const GEMINI_DESKTOP_RISK_CONSENT_VERSION = 'v1.2.29-wave1'

export type CocoGeminiChannelMeta = {
  id: CocoGeminiChannel
  label: string
  shortLabel: string
  badge: string
  badgeTone: 'ok' | 'exp'
  desc: string
}

export const LEGACY_GEMINI_CLI_META: CocoGeminiChannelMeta = {
  id: 'cli',
  label: 'Gemini CLI（已下线）',
  shortLabel: '命令行（已下线）',
  badge: '已下线',
  badgeTone: 'exp',
  desc: '旧版命令行通道已于 v1.2.30 下线，原历史记录与草稿完整只读保留。'
}

export const COCO_GEMINI_CHANNELS: readonly CocoGeminiChannelMeta[] = [
  {
    id: 'api',
    label: 'Google Gemini 官方 API',
    shortLabel: '官方 API 直连',
    badge: '默认 · 极速',
    badgeTone: 'ok',
    desc: '零安装、原生流式直连官方接口；干净 Windows 填密钥即聊，绝不默认锁死输入框。'
  },
  {
    id: 'desktop-bridge',
    label: 'Gemini 桌面端桥接',
    shortLabel: '桌面端桥接（规划中）',
    badge: '第二波专题规划中',
    badgeTone: 'exp',
    desc: 'Wave 2B 独立专题：零 Python 依赖的原生 Windows 无障碍低频人工桥接（严禁定时/并发）。'
  }
] as const

export function sanitizeGeminiDesktopBridgeConsent(raw: unknown): CocoGeminiDesktopBridgeConsent {
  if (typeof raw !== 'object' || raw === null) {
    return {
      accepted: false,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    }
  }
  const entries = new Map<string, unknown>(Object.entries(raw))
  const rawVersionValue = entries.get('version')
  const rawVersion = typeof rawVersionValue === 'string' ? rawVersionValue.trim() : ''
  const version = rawVersion.length > 0 ? rawVersion : GEMINI_DESKTOP_RISK_CONSENT_VERSION
  // 版本号变更后需重新确认风险，避免旧版同意态静默沿用
  if (entries.get('accepted') !== true || version !== GEMINI_DESKTOP_RISK_CONSENT_VERSION) {
    return {
      accepted: false,
      version: GEMINI_DESKTOP_RISK_CONSENT_VERSION
    }
  }
  const rawAcceptedAt = entries.get('acceptedAt')
  const acceptedAt =
    typeof rawAcceptedAt === 'number' && Number.isFinite(rawAcceptedAt) && rawAcceptedAt > 0
      ? rawAcceptedAt
      : undefined
  return acceptedAt !== undefined
    ? { accepted: true, acceptedAt, version: GEMINI_DESKTOP_RISK_CONSENT_VERSION }
    : { accepted: true, version: GEMINI_DESKTOP_RISK_CONSENT_VERSION }
}

export function getGeminiChannelMeta(channel: CocoGeminiChannel): CocoGeminiChannelMeta {
  if (channel === 'cli') {
    return LEGACY_GEMINI_CLI_META
  }
  return COCO_GEMINI_CHANNELS.find((item) => item.id === channel) ?? COCO_GEMINI_CHANNELS[0]
}
