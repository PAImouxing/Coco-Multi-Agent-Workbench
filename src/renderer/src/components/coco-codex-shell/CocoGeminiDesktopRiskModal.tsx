import type React from 'react'
import { useEffect, useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'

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
  initialChecked?: boolean
  detectDesktopInstalled?: () => Promise<GeminiDesktopInstallStatus>
  onClose: () => void
  onConfirmRisk: () => void
}

const DESKTOP_BRIDGE_RISK_ITEMS: readonly { title: string; desc: string }[] = [
  {
    title: '1. 不偷 Cookie、不改官方文件，但仍存在官方风控与条款风险',
    desc: '本通道仅通过系统原生无障碍接口与本机官方桌面端协作，绝不窃取登录态或篡改安装文件；但第三方自动化交互仍可能触发官方风控或条款限制，需由您自行评估并承担风险。'
  },
  {
    title: '2. 仅限低频人工聊天与聊方案，严禁定时或并发调用',
    desc: '桌面端桥接定位于偶尔手动探讨思路，禁止接入定时任务、批处理脚本或多任务并发请求，以免造成窗口冲突或账号异常。'
  },
  {
    title: '3. 需自行安装登录官方桌面端，且运行期间不可最小化',
    desc: '干净 Windows 默认不包含官方桌面端；启用前需自行完成官方安装与登录，桥接对话时需保持客户端窗口处于可见未最小化状态。'
  },
  {
    title: '4. 会话严格隔离，Wave 2B 独立专题验证后解锁',
    desc: '桌面端桥接历史与官方 API 及历史只读归档彻底隔离，绝不跨通道混发；当前仅开放界面展示、风险确认持久化与只读安装检测，零 Python 依赖的原生无障碍低频人工桥接将于 Wave 2B 独立专题验证后解锁。'
  }
] as const

function CocoGeminiDesktopRiskModalContent(
  props: Omit<CocoGeminiDesktopRiskModalProps, 'open'>
): React.JSX.Element {
  const { initialChecked = false, detectDesktopInstalled, onClose, onConfirmRisk } = props
  const [checked, setChecked] = useState<boolean>(Boolean(initialChecked))
  const [probeState, setProbeState] = useState<{
    loading: boolean
    result: GeminiDesktopInstallStatus | null
  }>({
    loading: true,
    result: null
  })

  useEffect(() => {
    let cancelled = false
    void probeGeminiDesktopInstalled(detectDesktopInstalled).then((result) => {
      if (!cancelled) {
        setProbeState({ loading: false, result })
      }
    })
    return () => {
      cancelled = true
    }
  }, [detectDesktopInstalled])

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
        aria-label="Gemini 桌面端桥接风险说明"
      >
        <div className="coco-orch-modal-head">
          <div>
            <h2 className="coco-v2-modal-title coco-gemini-risk-title">
              <ShieldAlert size={16} aria-hidden="true" />
              <span>Gemini 桌面端桥接（实验性）风险说明</span>
            </h2>
            <p className="coco-v2-modal-desc">
              Wave 2B 独立专题规划中：零 Python 依赖的原生 Windows
              无障碍低频人工桥接（严禁定时/并发），当前仅开放风险确认与本机只读安装检测。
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
              未检测到本机官方 Gemini 桌面端（当前系统：{probeState.result?.platform ?? 'unknown'}）
            </span>
          )}
        </div>

        <div className="coco-orch-modal-card coco-gemini-risk-list">
          {DESKTOP_BRIDGE_RISK_ITEMS.map((item) => (
            <div key={item.title} className="coco-orch-modal-row coco-gemini-risk-row">
              <div className="coco-orch-modal-row-text">
                <div className="coco-orch-modal-row-title">{item.title}</div>
                <div className="coco-orch-modal-row-sub">{item.desc}</div>
              </div>
            </div>
          ))}
        </div>

        <label className="coco-gemini-risk-consent">
          <input
            type="checkbox"
            data-testid="gemini-risk-checkbox"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <span>我已完整阅读并知晓上述 4 条风险说明（仅确认知情，第一波不开放发送）</span>
        </label>

        <div className="coco-gemini-risk-actions">
          <button type="button" className="coco-v2-btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="coco-v2-btn-primary"
            data-testid="gemini-risk-confirm"
            disabled={!checked}
            onClick={onConfirmRisk}
          >
            已知晓风险（第二波解锁）
          </button>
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
      initialChecked={props.initialChecked}
      detectDesktopInstalled={props.detectDesktopInstalled}
      onClose={props.onClose}
      onConfirmRisk={props.onConfirmRisk}
    />
  )
}
