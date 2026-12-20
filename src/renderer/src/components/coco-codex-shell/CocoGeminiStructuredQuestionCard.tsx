import type React from 'react'
import { useState } from 'react'
import type {
  GeminiDesktopInteractiveCard,
  GeminiDesktopInteractiveCardActionKind
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'

export function CocoGeminiStructuredQuestionCard(props: {
  card: GeminiDesktopInteractiveCard
  busyKey: string | null
  onInvoke: (
    cardFingerprint: string,
    buttonName: string,
    actionKind: GeminiDesktopInteractiveCardActionKind,
    customInputText?: string
  ) => void
}): React.JSX.Element {
  const { card, busyKey, onInvoke } = props
  const [customInput, setCustomInput] = useState('')
  const optionActions = card.actions.filter((a) => a.kind === 'option')
  const submitAction = card.actions.find((a) => a.kind === 'submit')
  const otherActions = card.actions.filter((a) => a.kind !== 'option' && a.kind !== 'submit')
  const submitDisabled =
    busyKey !== null ||
    (Boolean(card.allowsCustomInput) && optionActions.length === 0 && !customInput.trim())

  return (
    <div
      className="coco-gemini-mirror-card coco-gemini-mirror-question"
      data-testid="gemini-structured-question-card"
      data-card-fingerprint={card.fingerprint}
    >
      <div className="coco-gemini-mirror-head">
        <span className="coco-gemini-mirror-badge">等待你的回答</span>
        <span className="coco-gemini-mirror-title">{card.title || 'Waiting for your answer'}</span>
      </div>
      {card.body ? <div className="coco-gemini-mirror-body">{card.body}</div> : null}
      {optionActions.length > 0 ? (
        <div className="coco-gemini-mirror-options">
          {optionActions.map((action, idx) => (
            <button
              key={`${action.name}-${action.index ?? action.label}`}
              type="button"
              className="coco-gemini-mirror-option-btn coco-v2-gemini-card-action-btn"
              data-selected={action.selected ? 'true' : 'false'}
              aria-pressed={Boolean(action.selected)}
              disabled={busyKey !== null}
              onClick={() => onInvoke(card.fingerprint, action.name, action.kind)}
            >
              <span className="coco-gemini-mirror-option-num">{action.index ?? idx + 1}</span>
              <span>{action.label || action.name}</span>
            </button>
          ))}
        </div>
      ) : null}
      {card.allowsCustomInput ? (
        <div className="coco-gemini-mirror-custom-row">
          <input
            type="text"
            className="coco-gemini-mirror-custom-input"
            data-testid="gemini-card-custom-input"
            placeholder={card.customInputPlaceholder || 'Add something else…'}
            value={customInput}
            disabled={busyKey !== null}
            onChange={(e) => setCustomInput(e.target.value)}
          />
          {submitAction ? (
            <button
              type="button"
              className="coco-v2-btn-primary coco-v2-gemini-card-action-btn"
              data-testid="gemini-card-submit-btn"
              disabled={submitDisabled}
              onClick={() =>
                onInvoke(card.fingerprint, submitAction.name, submitAction.kind, customInput)
              }
            >
              {submitAction.label || submitAction.name}
            </button>
          ) : null}
        </div>
      ) : submitAction ? (
        <div className="coco-gemini-mirror-actions">
          <button
            type="button"
            className="coco-v2-btn-primary coco-v2-gemini-card-action-btn"
            data-testid="gemini-card-submit-btn"
            disabled={busyKey !== null}
            onClick={() => onInvoke(card.fingerprint, submitAction.name, submitAction.kind)}
          >
            {submitAction.label || submitAction.name}
          </button>
        </div>
      ) : null}
      {otherActions.length > 0 ? (
        <div className="coco-gemini-mirror-actions">
          {otherActions.map((action) => (
            <button
              key={action.name}
              type="button"
              className="coco-v2-pill-btn coco-v2-gemini-card-action-btn"
              disabled={busyKey !== null}
              onClick={() => onInvoke(card.fingerprint, action.name, action.kind)}
            >
              {action.label || action.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
