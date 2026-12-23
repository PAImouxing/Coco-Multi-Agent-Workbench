import type React from 'react'
import { useMemo, useState } from 'react'
import { AlertTriangle, ExternalLink, Info, ListChecks, ShieldAlert } from 'lucide-react'
import {
  sanitizeGeminiInteractiveCard,
  type GeminiDesktopCircuitReason,
  type GeminiDesktopInteractiveCard,
  type GeminiDesktopInteractiveCardAction,
  type GeminiDesktopInteractiveCardActionKind,
  type GeminiDesktopPageView,
  type GeminiDesktopSafetyState
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { CocoGeminiStructuredQuestionCard } from './CocoGeminiStructuredQuestionCard'

export type CocoGeminiInteractiveCardsProps = {
  cards: readonly GeminiDesktopInteractiveCard[]
  pageView?: GeminiDesktopPageView
  safetyState?: GeminiDesktopSafetyState
  circuitReason?: GeminiDesktopCircuitReason
  circuitMessage?: string
  onClickCardAction: (params: {
    cardFingerprint: string
    buttonName: string
    actionKind?: GeminiDesktopInteractiveCardActionKind
    customInputText?: string
  }) => Promise<void>
  onOpenOfficialApp: () => void
  onRecheck?: () => void
}

type SafetyWallKind = 'captcha' | 'auth_wall' | 'rate_limited'

function resolveSafetyWallKind(
  safetyState?: GeminiDesktopSafetyState,
  circuitReason?: GeminiDesktopCircuitReason
): SafetyWallKind | null {
  if (safetyState === 'captcha' || safetyState === 'auth_wall' || safetyState === 'rate_limited') {
    return safetyState
  }
  if (
    circuitReason === 'captcha' ||
    circuitReason === 'auth_wall' ||
    circuitReason === 'rate_limited'
  ) {
    return circuitReason
  }
  return null
}

function getSafetyWallCopy(
  kind: SafetyWallKind,
  circuitMessage?: string
): {
  title: string
  detail: string
} {
  if (kind === 'captcha') {
    return {
      title: '官方 Gemini 网页端需要人工完成人机验证',
      detail:
        circuitMessage ||
        '检测到验证码 / 人机校验，Coco 严禁自动代点或绕过，请前往官方 Gemini 网页端亲自完成后点击「重新检查」。'
    }
  }
  if (kind === 'auth_wall') {
    return {
      title: '官方 Gemini 网页端需要登录 Google 账号',
      detail:
        circuitMessage || '检测到登录拦截页，请打开官方 Gemini 网页端完成登录后点击「重新检查」。'
    }
  }
  return {
    title: '官方 Gemini 网页端已触发额度或频率限流',
    detail: circuitMessage || '请前往官方 Gemini 网页端查看具体配额提示，或稍后点击「重新检查」。'
  }
}

function getActionButtonClass(
  action: GeminiDesktopInteractiveCardAction,
  highRisk: boolean
): string {
  if (highRisk) {
    return 'coco-v2-pill-btn coco-v2-gemini-card-action-btn'
  }
  return action.kind === 'primary' || action.kind === 'submit'
    ? 'coco-v2-btn-primary coco-v2-gemini-card-action-btn'
    : 'coco-v2-pill-btn coco-v2-gemini-card-action-btn'
}

export function CocoGeminiInteractiveCards(
  props: CocoGeminiInteractiveCardsProps
): React.JSX.Element | null {
  const {
    cards,
    pageView,
    safetyState,
    circuitReason,
    circuitMessage,
    onClickCardAction,
    onOpenOfficialApp,
    onRecheck
  } = props
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const safetyWallKind = resolveSafetyWallKind(safetyState, circuitReason)
  const cardsBlockedByPageView = pageView === 'non_chat_page'
  const sanitizedCards = useMemo(
    () =>
      cardsBlockedByPageView
        ? []
        : cards
            .map((card) => sanitizeGeminiInteractiveCard(card))
            .filter((card): card is GeminiDesktopInteractiveCard => card !== null),
    [cards, cardsBlockedByPageView]
  )

  if (!safetyWallKind && sanitizedCards.length === 0) {
    return null
  }

  const handleInvoke = (
    cardFingerprint: string,
    buttonName: string,
    actionKind?: GeminiDesktopInteractiveCardActionKind,
    customInputText?: string
  ): void => {
    const key = `${cardFingerprint}:${buttonName}`
    if (busyKey !== null) {
      return
    }
    setBusyKey(key)
    void onClickCardAction({
      cardFingerprint,
      buttonName,
      ...(actionKind ? { actionKind } : {}),
      ...(customInputText?.trim() ? { customInputText: customInputText.trim() } : {})
    }).finally(() => {
      setBusyKey(null)
    })
  }

  return (
    <div className="coco-gemini-mirror-stack" data-testid="gemini-interactive-cards">
      {safetyWallKind ? (
        <div
          className="coco-gemini-mirror-card coco-gemini-mirror-safety"
          data-testid="gemini-safety-wall-card"
          data-safety-kind={safetyWallKind}
          role="alert"
        >
          <div className="coco-gemini-mirror-head">
            <AlertTriangle size={14} aria-hidden="true" />
            <span className="coco-gemini-mirror-title">
              {getSafetyWallCopy(safetyWallKind, circuitMessage).title}
            </span>
          </div>
          <div className="coco-gemini-mirror-body">
            {getSafetyWallCopy(safetyWallKind, circuitMessage).detail}
          </div>
          <div className="coco-gemini-mirror-actions">
            <button
              type="button"
              className="coco-v2-btn-primary"
              data-testid="gemini-safety-open-official"
              onClick={onOpenOfficialApp}
            >
              <ExternalLink size={12} aria-hidden="true" />
              <span>打开官方网页端</span>
            </button>
            {onRecheck ? (
              <button type="button" className="coco-v2-pill-btn" onClick={onRecheck}>
                重新检查
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {!safetyWallKind
        ? sanitizedCards.map((card) => {
            if (card.kind === 'structured_question') {
              return (
                <CocoGeminiStructuredQuestionCard
                  key={card.fingerprint}
                  card={card}
                  busyKey={busyKey}
                  onInvoke={handleInvoke}
                />
              )
            }
            if (card.kind === 'dismissible_notice') {
              return (
                <div
                  key={card.fingerprint}
                  className="coco-gemini-mirror-notice"
                  data-testid="gemini-dismissible-notice-card"
                  role="status"
                >
                  <span className="coco-gemini-mirror-notice-text">
                    <Info size={13} aria-hidden="true" />
                    <span>{card.body || card.title}</span>
                  </span>
                  <div className="coco-gemini-mirror-actions">
                    {card.actions.map((action) => (
                      <button
                        key={action.name}
                        type="button"
                        className="coco-v2-pill-btn coco-v2-gemini-card-action-btn"
                        disabled={busyKey !== null}
                        onClick={() => handleInvoke(card.fingerprint, action.name, action.kind)}
                      >
                        {action.label || action.name}
                      </button>
                    ))}
                  </div>
                </div>
              )
            }
            if (card.kind === 'research_plan') {
              return (
                <div
                  key={card.fingerprint}
                  className="coco-gemini-mirror-card coco-gemini-mirror-plan"
                  data-testid="gemini-research-plan-card"
                >
                  <div className="coco-gemini-mirror-head">
                    <ListChecks size={14} aria-hidden="true" />
                    <span className="coco-gemini-mirror-title">
                      {card.title || 'Deep research 研究计划'}
                    </span>
                  </div>
                  {card.steps && card.steps.length > 0 ? (
                    <ol className="coco-gemini-mirror-steps">
                      {card.steps.map((step) => (
                        <li key={`${card.fingerprint}-${step}`}>{step}</li>
                      ))}
                    </ol>
                  ) : card.body ? (
                    <div className="coco-gemini-mirror-body">{card.body}</div>
                  ) : null}
                  <div className="coco-gemini-mirror-actions">
                    {card.actions.map((action) => (
                      <button
                        key={action.name}
                        type="button"
                        className={getActionButtonClass(action, false)}
                        disabled={busyKey !== null}
                        onClick={() => handleInvoke(card.fingerprint, action.name, action.kind)}
                      >
                        {action.label || action.name}
                      </button>
                    ))}
                  </div>
                </div>
              )
            }
            return (
              <div
                key={card.fingerprint}
                className="coco-gemini-mirror-card coco-gemini-mirror-highrisk"
                data-testid="gemini-sensitive-confirm-card"
                role="alert"
              >
                <div className="coco-gemini-mirror-head">
                  <ShieldAlert size={14} aria-hidden="true" />
                  <span className="coco-gemini-mirror-title">
                    {card.title || '官方网页端高风险确认'}
                  </span>
                  <span className="coco-gemini-mirror-risk-pill">需亲自确认 · 无始终允许</span>
                </div>
                {card.body ? <div className="coco-gemini-mirror-body">{card.body}</div> : null}
                <div className="coco-gemini-mirror-actions">
                  {card.actions.map((action) => (
                    <button
                      key={action.name}
                      type="button"
                      className={getActionButtonClass(action, true)}
                      disabled={busyKey !== null}
                      onClick={() => handleInvoke(card.fingerprint, action.name, action.kind)}
                    >
                      {action.label || action.name}
                    </button>
                  ))}
                  <button type="button" className="coco-v2-pill-btn" onClick={onOpenOfficialApp}>
                    去官方网页端核实
                  </button>
                </div>
              </div>
            )
          })
        : null}
    </div>
  )
}
