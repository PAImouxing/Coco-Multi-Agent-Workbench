import type { CustomApiTokenSummary } from '../../../../shared/api-tokens/custom-api-tokens'
import type { CocoRecentSession } from './coco-codex-shell-types'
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

export type CocoGeminiDesktopBridgeConsent = {
  accepted: boolean
  acceptedAt?: number
  version: string
}

export const GEMINI_DESKTOP_RISK_CONSENT_VERSION = 'v1.2.29-wave1'

export const GEMINI_CLI_SLOW_RESPONSE_MS = 3000

export type CocoGeminiChannelMeta = {
  id: CocoGeminiChannel
  label: string
  shortLabel: string
  badge: string
  badgeTone: 'ok' | 'exp'
  desc: string
}

export const COCO_GEMINI_CHANNELS: readonly CocoGeminiChannelMeta[] = [
  {
    id: 'cli',
    label: 'Gemini CLI（官方命令行）',
    shortLabel: '官方命令行',
    badge: '默认',
    badgeTone: 'ok',
    desc: '官方本地命令行协议，支持读写项目文件；自带 3 秒慢响应提示与真实报错直显。'
  },
  {
    id: 'api',
    label: 'Google Gemini 官方 API',
    shortLabel: '官方 API 直连',
    badge: '极速',
    badgeTone: 'ok',
    desc: '零安装、原生流式直连官方接口；适合在干净 Windows 下直接填密钥开聊。'
  },
  {
    id: 'desktop-bridge',
    label: 'Gemini 桌面端桥接',
    shortLabel: '桌面端桥接（实验性）',
    badge: '实验 · 第二波解锁',
    badgeTone: 'exp',
    desc: '不偷登录态、不改官方文件，通过原生无障碍后台对接本机官方桌面端（仅限低频人工聊方案）。'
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
  return COCO_GEMINI_CHANNELS.find((item) => item.id === channel) ?? COCO_GEMINI_CHANNELS[0]
}

export type GeminiCliErrorDiagnosis = {
  summary: string
  suggestApiSwitch: boolean
  suggestAntigravitySwitch: boolean
}

const REGION_OR_ACCOUNT_ERROR_RE =
  /code\s*assist|permission_denied|\b403\b|region|unsupported|not\s+available\s+in\s+your|个人号|地区|受限/i

const AUTH_OR_KEY_ERROR_RE =
  /api\s*key|unauthenticated|unauthorized|\b401\b|not\s+signed\s+in|auth(?:entication)?|credential|login|鉴权|密钥|未登录/i

const NETWORK_OR_PROXY_ERROR_RE =
  /proxy|econnrefused|etimedout|enotfound|econnreset|fetch\s+failed|network|socket|timeout|代理|网络/i

export function diagnoseGeminiCliErrorText(
  rawError: string | null | undefined
): GeminiCliErrorDiagnosis | null {
  if (typeof rawError !== 'string') {
    return null
  }
  const cleaned = rawError.trim().replace(/\s+/g, ' ')
  if (cleaned.length === 0) {
    return null
  }

  if (REGION_OR_ACCOUNT_ERROR_RE.test(cleaned)) {
    return {
      summary: `检测到 Gemini CLI 账号或地区受限，原始报错：${cleaned}`,
      suggestApiSwitch: true,
      suggestAntigravitySwitch: true
    }
  }

  if (AUTH_OR_KEY_ERROR_RE.test(cleaned)) {
    return {
      summary: `Gemini CLI 鉴权失败或缺少密钥，原始报错：${cleaned}`,
      suggestApiSwitch: true,
      suggestAntigravitySwitch: true
    }
  }

  if (NETWORK_OR_PROXY_ERROR_RE.test(cleaned)) {
    return {
      summary: `Gemini CLI 网络或代理连接失败，原始报错：${cleaned}`,
      suggestApiSwitch: true,
      suggestAntigravitySwitch: true
    }
  }

  return {
    summary: `Gemini CLI 执行报错（可切到官方 API 或 Antigravity）：${cleaned}`,
    suggestApiSwitch: true,
    suggestAntigravitySwitch: true
  }
}
