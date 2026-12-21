import type React from 'react'
import { AlertTriangle, Zap } from 'lucide-react'
import type { CocoGeminiChannel } from './coco-gemini-channels'

export {
  CocoGeminiDesktopRiskModal,
  type CocoGeminiDesktopRiskModalProps,
  type GeminiDesktopInstallStatus
} from './CocoGeminiDesktopRiskModal'
export {
  CocoGeminiChannelReadonlyBar,
  type CocoGeminiChannelReadonlyBarProps
} from './CocoGeminiChannelReadonlyBar'
export {
  CocoGeminiDesktopHealthCard,
  type CocoGeminiDesktopHealthCardProps
} from './CocoGeminiDesktopHealthCard'
export {
  CocoGeminiDesktopStatusBar,
  type CocoGeminiDesktopStatusBarProps
} from './CocoGeminiDesktopStatusBar'
export {
  CocoGeminiInteractiveCards,
  type CocoGeminiInteractiveCardsProps
} from './CocoGeminiInteractiveCards'

export type CocoGeminiSlowAndErrorBarProps = {
  channel: CocoGeminiChannel
  errorText?: string | null
  hasGeminiApiToken: boolean
  onOpenApiTokenSettings: () => void
}

export function CocoGeminiSlowAndErrorBar(
  props: CocoGeminiSlowAndErrorBarProps
): React.JSX.Element | null {
  const { channel, errorText, hasGeminiApiToken, onOpenApiTokenSettings } = props

  const cleanedError = typeof errorText === 'string' ? errorText.trim().replace(/\s+/g, ' ') : ''
  const showMissingApiTokenNotice = channel === 'api' && !hasGeminiApiToken

  if (!cleanedError && !showMissingApiTokenNotice) {
    return null
  }

  return (
    <div className="coco-gemini-status-stack">
      {cleanedError ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-error-bar"
          data-testid="gemini-error-notice"
          role="alert"
        >
          <span className="coco-gemini-notice-text">
            <AlertTriangle size={14} aria-hidden="true" />
            <span>Gemini 官方接口报错：{cleanedError}</span>
          </span>
          <div className="coco-gemini-notice-actions">
            <button type="button" className="coco-v2-pill-btn" onClick={onOpenApiTokenSettings}>
              {hasGeminiApiToken ? '检查 API 配置' : '配置 API 令牌'}
            </button>
          </div>
        </div>
      ) : null}

      {showMissingApiTokenNotice ? (
        <div
          className="coco-gemini-notice-bar coco-gemini-api-tip-bar"
          data-testid="gemini-api-missing-notice"
          role="status"
        >
          <span className="coco-gemini-notice-text">
            <Zap size={14} aria-hidden="true" />
            <span>官方 API 直连已就绪：配置 Google Gemini API 令牌即可零安装流式开聊</span>
          </span>
          <div className="coco-gemini-notice-actions">
            <button type="button" className="coco-v2-btn-primary" onClick={onOpenApiTokenSettings}>
              配置 API 令牌
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
