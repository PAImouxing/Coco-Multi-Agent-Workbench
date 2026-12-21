import type {
  GeminiDesktopHealthReport,
  GeminiDesktopSendResult,
  GeminiDesktopSessionAnchor
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { ActiveBridgeRun } from './coco-gemini-bridge-reply-poller'
import type { SendFailFn } from './coco-gemini-bridge-send-tx'

export function checkBoundAnchorConflict(
  boundAnchor: GeminiDesktopSessionAnchor | null,
  expectedAnchor: GeminiDesktopSessionAnchor | null
): string | null {
  if (
    boundAnchor &&
    expectedAnchor &&
    (expectedAnchor.processInstanceId !== boundAnchor.processInstanceId ||
      expectedAnchor.transcriptFingerprint !== boundAnchor.transcriptFingerprint)
  ) {
    return '检测到会话锚点与主进程已绑定记录不一致，为防串台已冻结本会话为只读，请新建会话。'
  }
  return null
}

export function checkHealthAnchorMismatch(
  effectiveAnchor: GeminiDesktopSessionAnchor | null,
  health: GeminiDesktopHealthReport
): string | null {
  if (!effectiveAnchor) {
    return null
  }
  const instanceChanged =
    Boolean(health.processInstanceId) &&
    health.processInstanceId !== effectiveAnchor.processInstanceId
  const fingerprintChanged =
    Boolean(health.transcriptFingerprint) &&
    health.transcriptFingerprint !== effectiveAnchor.transcriptFingerprint
  if (!instanceChanged && !fingerprintChanged) {
    return null
  }
  return instanceChanged
    ? '检测到 Gemini 桌面端进程已重启或更换实例，为防串台已冻结本会话为只读，请新建会话。'
    : '检测到 Gemini 桌面端当前会话内容已变化（可能已切换对话或账号），为防串台已冻结本会话为只读，请新建会话。'
}

export function createSendAbortGate(params: {
  run: ActiveBridgeRun
  sessionId: string
  isSessionDiscarded: (sessionId: string) => boolean
  isConsentActive: () => Promise<boolean>
  rollbackStagedEditor: () => Promise<void>
  fail: SendFailFn
}): () => Promise<GeminiDesktopSendResult | null> {
  const { run, sessionId, rollbackStagedEditor, fail } = params
  const checkLocal = async (): Promise<GeminiDesktopSendResult | null> => {
    if (run.consentRevoked) {
      await rollbackStagedEditor()
      return await fail(
        'consent_required',
        '桌面端桥接授权已被撤销，已终止发送（未点击发送按钮）。'
      )
    }
    if (
      run.discarded ||
      run.abortController.signal.aborted ||
      params.isSessionDiscarded(sessionId)
    ) {
      await rollbackStagedEditor()
      return await fail('session_discarded', '该会话已删除或取消，已终止发送（未点击发送按钮）。')
    }
    return null
  }
  return async () => {
    const localBefore = await checkLocal()
    if (localBefore) {
      return localBefore
    }
    if (!(await params.isConsentActive())) {
      await rollbackStagedEditor()
      return await fail(
        'consent_required',
        '桌面端桥接授权已被撤销，已终止发送（未点击发送按钮）。'
      )
    }
    return await checkLocal()
  }
}
