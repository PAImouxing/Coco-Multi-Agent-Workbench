import { createHash, randomBytes } from 'node:crypto'
import {
  GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS,
  isForbiddenGeminiCardActionName
} from '../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type * as BT from '../../../shared/agent-accounts/gemini-desktop-bridge-types'

type GestureEntry = {
  sessionId: string
  textDigest: string
  senderId?: number
  expiresAt: number
}

export type IssueGestureTokenParams = {
  sessionId: string
  textDigest: string
  windowVisible: boolean
  senderId?: number
}

export type IssueGestureTokenResult =
  | { ok: true; token: string; expiresAt: number }
  | { ok: false; message: string }

export class GeminiWebGestureStore {
  private readonly tokens = new Map<string, GestureEntry>()
  private readonly now: () => number

  constructor(now: () => number = () => Date.now()) {
    this.now = now
  }

  issue(params: IssueGestureTokenParams): IssueGestureTokenResult {
    if (!params.windowVisible) {
      return { ok: false, message: '仅允许在 Coco 主窗口可见时通过人工手势触发桥接发送。' }
    }
    const sessionId = params.sessionId.trim()
    const textDigest = params.textDigest.trim().toLowerCase()
    if (!sessionId || !/^[0-9a-f]{64}$/.test(textDigest)) {
      return { ok: false, message: '人工手势凭证参数无效。' }
    }
    const nowMs = this.now()
    for (const [key, entry] of this.tokens) {
      if (entry.expiresAt <= nowMs) {
        this.tokens.delete(key)
      }
    }
    const token = randomBytes(24).toString('hex')
    const expiresAt = nowMs + GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS
    this.tokens.set(token, {
      sessionId,
      textDigest,
      ...(params.senderId !== undefined ? { senderId: params.senderId } : {}),
      expiresAt
    })
    return { ok: true, token, expiresAt }
  }

  consume(token: string, sessionId: string, text: string, senderId?: number): boolean {
    const entry = this.tokens.get(token)
    if (!entry) {
      return false
    }
    // Atomic single-use deletion before validation prevents token replay.
    this.tokens.delete(token)
    if (
      entry.expiresAt < this.now() ||
      (entry.senderId !== undefined && entry.senderId !== senderId)
    ) {
      return false
    }
    const digest = createHash('sha256').update(text, 'utf8').digest('hex')
    return entry.sessionId === sessionId.trim() && entry.textDigest === digest
  }

  clear(): void {
    this.tokens.clear()
  }
}

export function checkSendGestureGate(
  gestures: GeminiWebGestureStore,
  params: {
    sessionId: string
    text: string
    gestureToken: string
    windowVisible: boolean
    senderId?: number
  },
  quota: BT.GeminiDesktopQuotaSnapshot
): BT.GeminiDesktopSendResult | null {
  if (!params.windowVisible) {
    return {
      ok: false,
      code: 'window_not_visible',
      message: '仅允许在 Coco 主窗口可见时发送 Gemini Web 桥接消息。',
      preserveDraft: true,
      quota
    }
  }
  if (!gestures.consume(params.gestureToken, params.sessionId, params.text, params.senderId)) {
    return {
      ok: false,
      code: 'gesture_token_invalid',
      message: '人工手势一次性凭证无效或已过期，已拦截发送。',
      preserveDraft: true,
      quota
    }
  }
  return null
}

export function checkCardClickGate(params: {
  windowVisible: boolean
  buttonName: string
}): BT.GeminiDesktopCardActionResult | null {
  if (!params.windowVisible) {
    return {
      ok: false,
      code: 'gesture_token_invalid',
      message: '仅允许在可见窗口内由用户亲自点击镜面卡片按钮。',
      foregroundUnchanged: true
    }
  }
  if (isForbiddenGeminiCardActionName(params.buttonName)) {
    return {
      ok: false,
      code: 'forbidden_action',
      message: '禁止通过桥接点击「始终允许 / 记住选择」类持久授权按钮。',
      foregroundUnchanged: true
    }
  }
  return null
}
