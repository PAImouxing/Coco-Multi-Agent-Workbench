import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import type { GeminiDesktopHealthReport } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { CocoGeminiDesktopHealthCard } from './CocoGeminiDesktopHealthCard'

export type GeminiDesktopInstallStatus = {
  installed: boolean
  detectedPath?: string
  platform: string
}

async function probeGeminiDesktopInstalled(
  detectDesktopInstalled?: () => Promise<GeminiDesktopInstallStatus>
): Promise<GeminiDesktopInstallStatus> {
  const platform =
    typeof navigator !== 'undefined' && navigator.platform ? navigator.platform : 'unknown'
  try {
    const detector =
      detectDesktopInstalled ??
      (typeof window !== 'undefined' ? window.api?.geminiDesktop?.detectInstalled : undefined)
    const result = typeof detector === 'function' ? await detector() : null
    if (!result || typeof result !== 'object') {
      return { installed: false, platform }
    }
    const detectedPath =
      typeof result.detectedPath === 'string' && result.detectedPath.trim()
        ? result.detectedPath.trim()
        : undefined
    return {
      installed: Boolean(result.installed),
      ...(detectedPath ? { detectedPath } : {}),
      platform:
        typeof result.platform === 'string' && result.platform.trim()
          ? result.platform.trim()
          : platform
    }
  } catch {
    return { installed: false, platform }
  }
}

export type CocoGeminiDesktopRiskModalProps = {
  open: boolean
  mode?: 'risk' | 'health'
  initialChecked?: boolean
  healthReport?: GeminiDesktopHealthReport | null
  checkingHealth?: boolean
  detectDesktopInstalled?: () => Promise<GeminiDesktopInstallStatus>
  onRunHealthCheck?: (options?: {
    clearCircuit?: boolean
  }) => Promise<GeminiDesktopHealthReport | null>
  onOpenOfficialApp?: () => void
  onRevokeConsent?: () => void
  onClose: () => void
  onConfirmRisk: () => void
}

const DESKTOP_BRIDGE_BOUNDARIES: readonly { title: string; desc: string }[] = [
  {
    title: '仅限本机人工交互',
    desc: '严禁定时任务、并发批处理或跨模型自动评审；仅在当前人工对话中按需发送。'
  },
  {
    title: '遵循官方配额 · 无本地硬限流',
    desc: '遵循官方 Gemini 网页端自身配额，仅保留全应用单飞与 2 秒防连点保护，不设本地硬限流。'
  },
  {
    title: '独立隔离网页窗口 · 防抢焦防串台',
    desc: '独立隔离网页窗口运行不抢占主焦点；切换对话、换号或重启时自动冻结旧会话只读。'
  },
  {
    title: '一次确认免打扰 · 随时撤销',
    desc: '主进程持久化授权状态，日常免每条弹窗；随时可撤销授权，撤销后旧历史与草稿转只读。'
  }
] as const

function CocoGeminiDesktopRiskModalContent(
  props: Omit<CocoGeminiDesktopRiskModalProps, 'open'>
): React.JSX.Element {
  const {
    mode = 'risk',
    initialChecked = false,
    healthReport = null,
    checkingHealth = false,
    detectDesktopInstalled,
    onRunHealthCheck,
    onOpenOfficialApp,
    onRevokeConsent,
    onClose,
    onConfirmRisk
  } = props
  const [checked, setChecked] = useState<boolean>(Boolean(initialChecked))
  const [localReport, setLocalReport] = useState<GeminiDesktopHealthReport | null>(healthReport)
  const [localChecking, setLocalChecking] = useState<boolean>(false)
  const [probeState, setProbeState] = useState<{
    loading: boolean
    result: GeminiDesktopInstallStatus | null
  }>({
    loading: true,
    result: null
  })

  useEffect(() => {
    if (healthReport) {
      setLocalReport(healthReport)
    }
  }, [healthReport])

  const triggerHealthCheck = useCallback(
    async (clearCircuit: boolean) => {
      const desktopApi = typeof window !== 'undefined' ? window.api?.geminiDesktop : undefined
      const runner =
        onRunHealthCheck ??
        (desktopApi?.runHealthCheck
          ? (opts?: { clearCircuit?: boolean }) => desktopApi.runHealthCheck(opts)
          : undefined)
      if (!runner) {
        return
      }
      setLocalChecking(true)
      try {
        const next = await runner({ clearCircuit })
        if (next) {
          setLocalReport(next)
        }
      } catch {
        // Keep previous report or empty fallback when native probe is unavailable.
      } finally {
        setLocalChecking(false)
      }
    },
    [onRunHealthCheck]
  )

  const isHealthMode = mode === 'health'

  useEffect(() => {
    let cancelled = false
    void probeGeminiDesktopInstalled(detectDesktopInstalled).then((result) => {
      if (!cancelled) {
        setProbeState({ loading: false, result })
      }
    })
    if (isHealthMode) {
      void triggerHealthCheck(false)
    }
    return () => {
      cancelled = true
    }
  }, [detectDesktopInstalled, isHealthMode, triggerHealthCheck])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const effectiveReport = localReport ?? healthReport
  const isChecking = checkingHealth || localChecking

  return (
    <div
      className="coco-v2-modal-backdrop coco-orch-modal-backdrop coco-gemini-risk-backdrop"
      data-testid="gemini-risk-modal"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        className="coco-v2-modal coco-orch-modal coco-gemini-risk-modal"
        role="dialog"
        aria-modal="true"
        aria-label={isHealthMode ? 'Gemini 网页端实时连接体检' : 'Gemini 网页端启用风险说明'}
      >
        <div className="coco-orch-modal-head coco-gemini-risk-head">
          <div>
            <h2 className="coco-v2-modal-title coco-gemini-risk-title">
              <ShieldAlert size={16} aria-hidden="true" />
              <span>
                {isHealthMode ? 'Gemini 网页端 · 实时连接体检' : '启用 Gemini 网页端（人工交互）'}
              </span>
            </h2>
            <p className="coco-v2-modal-desc">
              {isHealthMode
                ? '「重新检查」用于实时检测隔离网页端连接状态并在异常恢复后解除熔断，不消耗官方配额。'
                : '通过独立隔离浏览器连接官方 Gemini 网页端，不提取 Cookie / Token、不改写网页认证；风险确认不替代厂商授权，可随时撤销。'}
            </p>
          </div>
          <button
            type="button"
            className="coco-orch-modal-close"
            aria-label="关闭风险说明弹窗"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="coco-gemini-risk-body" data-testid="gemini-risk-modal-body">
          <div
            className="coco-gemini-probe-box"
            data-testid="gemini-desktop-probe-status"
            role="status"
          >
            {probeState.loading ? (
              <span>正在只读检测本机官方 Gemini 网页端运行环境...</span>
            ) : probeState.result?.installed ? (
              <span>
                已检测到本机官方 Gemini 网页端运行环境
                {probeState.result.detectedPath ? `（${probeState.result.detectedPath}）` : ''}
              </span>
            ) : (
              <span>
                未检测到本机官方 Gemini 网页端运行环境（当前系统：
                {probeState.result?.platform ?? 'unknown'}）
              </span>
            )}
          </div>

          {!isHealthMode ? (
            <div className="coco-gemini-boundary-grid">
              {DESKTOP_BRIDGE_BOUNDARIES.map((item) => (
                <div key={item.title} className="coco-gemini-boundary-card">
                  <div className="coco-gemini-boundary-title">{item.title}</div>
                  <div className="coco-gemini-boundary-desc">{item.desc}</div>
                </div>
              ))}
            </div>
          ) : null}

          <CocoGeminiDesktopHealthCard
            report={effectiveReport}
            loading={isChecking}
            showRecheckButton={isHealthMode}
            onOpenOfficialApp={isHealthMode ? onOpenOfficialApp : undefined}
            onRecheck={isHealthMode ? () => void triggerHealthCheck(true) : undefined}
          />
        </div>

        <div className="coco-gemini-risk-foot" data-testid="gemini-risk-modal-foot">
          {!isHealthMode ? (
            <label className="coco-gemini-risk-consent">
              <input
                type="checkbox"
                data-testid="gemini-risk-checkbox"
                checked={checked}
                onChange={(event) => setChecked(event.target.checked)}
              />
              <span>
                我已完整阅读并理解上述风险与使用边界，确认仅用于本机人工交互，并自行承担相关条款与验证码/冷却风险。
              </span>
            </label>
          ) : null}

          <div className="coco-gemini-risk-actions">
            {isHealthMode && onRevokeConsent ? (
              <button
                type="button"
                className="coco-v2-pill-btn coco-gemini-pill-danger"
                data-testid="gemini-consent-revoke"
                onClick={onRevokeConsent}
              >
                撤销授权并停用
              </button>
            ) : (
              <span className="coco-gemini-risk-footnote">
                仅作用于本机 Gemini 网页端通道，随时可在连接体检中撤销授权
              </span>
            )}
            <div className="coco-gemini-risk-btn-group">
              <button type="button" className="coco-v2-btn-secondary" onClick={onClose}>
                {isHealthMode ? '关闭' : '取消'}
              </button>
              {!isHealthMode ? (
                <button
                  type="button"
                  className="coco-v2-btn-primary"
                  data-testid="gemini-risk-confirm"
                  disabled={!checked}
                  onClick={onConfirmRisk}
                >
                  确认风险并启用网页端
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function CocoGeminiDesktopRiskModal(
  props: CocoGeminiDesktopRiskModalProps
): React.JSX.Element | null {
  if (!props.open) {
    return null
  }
  const { open: _open, ...rest } = props
  return <CocoGeminiDesktopRiskModalContent {...rest} />
}
