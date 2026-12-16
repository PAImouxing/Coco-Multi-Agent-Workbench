import React from 'react'
import { KeyRound, Plus, X } from 'lucide-react'
import type {
  CustomApiTokenProvider,
  CustomApiTokenSummary
} from '../../../../shared/api-tokens/custom-api-tokens'
import { describeApiTokenProviderShortLabel } from './coco-api-tokens-client'

export type ApiProtocolChoice = {
  provider: CustomApiTokenProvider
  label: string
  defaultBaseUrl: string
  placeholder: string
}

export const API_PROTOCOL_CHOICES: readonly ApiProtocolChoice[] = [
  {
    provider: 'openai-compatible',
    label: 'OpenAI 兼容',
    defaultBaseUrl: 'https://api.openai.com/v1',
    placeholder: 'https://api.openai.com/v1 或中转站 /v1 地址'
  },
  {
    provider: 'anthropic',
    label: 'Anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    placeholder: 'https://api.anthropic.com'
  },
  {
    provider: 'google',
    label: 'Google',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    placeholder: 'https://generativelanguage.googleapis.com'
  }
]

export const KNOWN_DEFAULT_API_URLS = new Set(
  API_PROTOCOL_CHOICES.map((item) => item.defaultBaseUrl)
)

export function CocoAddAgentModelTags(props: {
  models: readonly string[]
  onRemove: (modelId: string) => void
}): React.JSX.Element | null {
  if (props.models.length === 0) {
    return null
  }
  return (
    <div className="coco-add-agent-model-tags">
      {props.models.map((modelId) => (
        <span key={modelId} className="coco-add-agent-model-tag">
          <span>{modelId}</span>
          <button
            type="button"
            className="coco-add-agent-model-remove"
            aria-label={`移除模型 ${modelId}`}
            onClick={() => props.onRemove(modelId)}
          >
            <X size={11} />
          </button>
        </span>
      ))}
    </div>
  )
}

export function CocoExistingApiTokensStrip(props: {
  tokens: readonly CustomApiTokenSummary[]
  onQuickAdd: (token: CustomApiTokenSummary) => void
}): React.JSX.Element | null {
  if (props.tokens.length === 0) {
    return null
  }
  return (
    <div className="coco-add-agent-existing-strip">
      <div className="coco-add-agent-existing-head">
        <KeyRound size={12} aria-hidden="true" />
        <span>检测到已加密保存的 API 令牌，可免重填直接加入侧边栏：</span>
      </div>
      <div className="coco-add-agent-existing-list">
        {props.tokens.map((token) => (
          <div key={token.id} className="coco-add-agent-existing-item">
            <div className="coco-add-agent-existing-meta">
              <span className="coco-add-agent-existing-name">{token.name}</span>
              <span className="coco-add-agent-existing-sub">
                {describeApiTokenProviderShortLabel(token.provider)}
              </span>
            </div>
            <button
              type="button"
              className="coco-add-agent-action-btn"
              onClick={() => props.onQuickAdd(token)}
            >
              <Plus size={12} />
              <span>一键加入侧栏</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
