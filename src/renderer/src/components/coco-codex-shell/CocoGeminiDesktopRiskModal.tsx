import type React from 'react'
import { useCallback, useEffect, useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopHealthReport
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { CocoGeminiDesktopHealthCard } from './CocoGeminiDesktopHealthCard'

export type GeminiDesktopInstallStatus = {
  installed: boolean
  detectedPath?: string
  platform: string
}

async function probeGeminiDesktopInstalled(
  detectDesktopInstalled?: () => Promise<GeminiDesktopInstallStatus>
): Promise<GeminiDesktopInstallStatus> {
  const fallbackPlatform =
    typeof navigator !== 'undefined' && typeof navigator.platform === 'string' && navigator.platform
      ? navigator.platform
      : 'unknown'
  const fallback: GeminiDesktopInstallStatus = {
    installed: false,
    platform: fallbackPlatform
  }
  try {
    const detector =
      detectDesktopInstalled ??
      (typeof window !== 'undefined' ? window.api?.geminiDesktop?.detectInstalled : undefined)
    if (typeof detector !== 'function') {
      return fallback
    }
    const result = await detector()
    if (typeof result !== 'object' || result === null) {
      return fallback
    }
    return {
      installed: Boolean(result.installed),
      ...(typeof result.detectedPath === 'string' && result.detectedPath.trim().length > 0
        ? { detectedPath: result.detectedPath.trim() }
        : {}),
      platform:
        typeof result.platform === 'string' && result.platform.trim().length > 0
          ? result.platform.trim()
          : fallbackPlatform
    }
  } catch {
    return fallback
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
  onRevokeConsent?: () => void
  onClose: () => void
  onConfirmRisk: () => void
}

const DESKTOP_BRIDGE_BOUNDARIES: readonly { title: string; desc: string }[] = [
  {
    title: '仅限低频人工纯文本聊天',
    desc: '严禁定时任务、跨模型自动评审、批处理或并发；不传附件、不改文件、不自动切换桌面端模式。'
  },
  {
    title: '自限护栏（跨重启保留）',
    desc: '全应用单飞 · 2 秒防连点 · 每 5 分钟 6 次 / 每小时 15 次 / 每日 40 次后台低频护栏 · 上限 8,000 字 · 零自动重试。'
  },
  {
    title: '桌面 2 防抢焦与防串台',
    desc: '桌面端须置于虚拟桌面 2 且未最小化；切对话、换号或重启即自动冻结旧会话只读。'
  },
  {
    title: '一次确认免打扰 · 随时撤销',
    desc: '主进程持久化协议版本，日常免每条弹窗；随时可撤销授权，撤销后旧历史与草稿转只读。'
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

  useEffect(() => {
    let cancelled = false
    void probeGeminiDesktopInstalled(detectDesktopInstalled).then((result) => {
      if (!cancelled) {
        setProbeState({ loading: false, result })
      }
    })
    void triggerHealthCheck(false)
    return () => {
      cancelled = true
    }
  }, [detectDesktopInstalled, triggerHealthCheck])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const effectiveReport = localReport ?? healthReport
  const isChecking = checkingHealth || localChecking
  const isHealthMode = mode === 'health'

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
        aria-label={isHealthMode ? 'Gemini 桌面端桥接 7 项实时体检' : 'Gemini 桌面端桥接风险说明'}
      >
        <div className="coco-orch-modal-head coco-gemini-risk-head">
          <div>
            <h2 className="coco-v2-modal-title coco-gemini-risk-title">
              <ShieldAlert size={16} aria-hidden="true" />
              <span>
                {isHealthMode
                  ? 'Gemini 桌面端桥接 · 7 项实时体检'
                  : '启用 Gemini 桌面端桥接（实验性 · 低频人工）'}
              </span>
              <span className="coco-gemini-ver-pill">{GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION}</span>
            </h2>
            <p className="coco-v2-modal-desc">
              {isHealthMode
                ? '「重新检查」仅用于解除异常熔断，绝不会清零今日/本小时/5 分钟低频护栏配额或 2 秒防连点冷却。'
                : '零 Python、零剪贴板、零抢焦原生无障碍桥接，不提取 Cookie / Token、不改安装包；风险确认不替代厂商授权，可随时撤销。'}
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
              <span>正在只读检测本机官方 Gemini 桌面端安装状态...</span>
            ) : probeState.result?.installed ? (
              <span>
                已检测到本机官方 Gemini 桌面端
                {probeState.result.detectedPath ? `（${probeState.result.detectedPath}）` : ''}
              </span>
            ) : (
              <span>
                未检测到本机官方 Gemini 桌面端（当前系统：{probeState.result?.platform ?? 'unknown'}
                ）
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
            showRecheckButton={true}
            onRecheck={() => void triggerHealthCheck(true)}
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
                我已完整阅读并理解上述风险、限流与使用边界，确认仅用于本机低频人工聊天，并自行承担相关条款与验证码/冷却风险。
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
                官方 Gemini API 直连永久默认且不受任何影响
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
                  确认风险并启用桌面端桥接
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
  return (
    <CocoGeminiDesktopRiskModalContent
      mode={props.mode}
      initialChecked={props.initialChecked}
      healthReport={props.healthReport}
      checkingHealth={props.checkingHealth}
      detectDesktopInstalled={props.detectDesktopInstalled}
      onRunHealthCheck={props.onRunHealthCheck}
      onRevokeConsent={props.onRevokeConsent}
      onClose={props.onClose}
      onConfirmRisk={props.onConfirmRisk}
    />
  )
}
