import { Eye, EyeOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  CUSTOM_API_TOKEN_DEFAULT_BASE_URL,
  CUSTOM_API_TOKEN_PROVIDER_LABELS,
  CUSTOM_API_TOKEN_PROVIDERS,
  isCustomApiTokenProvider,
  resolveEffectiveApiEndpoint,
  type CustomApiTokenProvider
} from '../../../../../shared/api-tokens/custom-api-tokens'

export type ApiTokenDraftState = {
  editingId: string | null
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey: string
  probedModels: string[]
  manualModelsText: string
}

export type KeyBindingTarget = {
  provider: CustomApiTokenProvider
  endpoint: string | null
}

export function CustomApiTokenDraftForm(props: {
  draft: ApiTokenDraftState
  saving: boolean
  showKey: boolean
  keyBindingRef: React.MutableRefObject<KeyBindingTarget | null>
  onChangeDraft: (next: ApiTokenDraftState) => void
  onToggleShowKey: () => void
  onCancel: () => void
  onSave: () => void
}): React.JSX.Element {
  const {
    draft,
    saving,
    showKey,
    keyBindingRef,
    onChangeDraft,
    onToggleShowKey,
    onCancel,
    onSave
  } = props

  return (
    <div data-settings-row="" className="space-y-4 py-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="coco-api-token-name">配置名称</Label>
          <Input
            id="coco-api-token-name"
            value={draft.name}
            onChange={(event) => onChangeDraft({ ...draft, name: event.target.value })}
            placeholder="例如：DeepSeek 个人令牌 / OpenAI 官方"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="coco-api-token-provider">提供方协议</Label>
          <select
            id="coco-api-token-provider"
            value={draft.provider}
            onChange={(event) => {
              const raw = event.target.value
              if (!isCustomApiTokenProvider(raw)) {
                return
              }
              keyBindingRef.current = null
              onChangeDraft({
                ...draft,
                provider: raw,
                baseUrl: CUSTOM_API_TOKEN_DEFAULT_BASE_URL[raw],
                apiKey: '',
                probedModels: []
              })
            }}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {CUSTOM_API_TOKEN_PROVIDERS.map((key) => (
              <option key={key} value={key}>
                {CUSTOM_API_TOKEN_PROVIDER_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="coco-api-token-url">Base URL（可选）</Label>
          <Input
            id="coco-api-token-url"
            value={draft.baseUrl}
            onChange={(event) => {
              const nextUrl = event.target.value
              const nextEffectiveEndpoint = resolveEffectiveApiEndpoint(draft.provider, nextUrl)
              const shouldClearKey = Boolean(
                draft.apiKey.trim() &&
                (!keyBindingRef.current ||
                  keyBindingRef.current.provider !== draft.provider ||
                  keyBindingRef.current.endpoint !== nextEffectiveEndpoint)
              )
              if (shouldClearKey) {
                keyBindingRef.current = null
              }
              onChangeDraft({
                ...draft,
                baseUrl: nextUrl,
                probedModels: nextUrl.trim() !== draft.baseUrl.trim() ? [] : draft.probedModels,
                ...(shouldClearKey ? { apiKey: '' } : {})
              })
            }}
            placeholder="https://api.openai.com/v1"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="coco-api-token-model">手工模型 ID（逗号分隔，刷新模型时保留）</Label>
          <Input
            id="coco-api-token-model"
            value={draft.manualModelsText}
            onChange={(event) => onChangeDraft({ ...draft, manualModelsText: event.target.value })}
            placeholder="例如：deepseek-chat, deepseek-reasoner 或 gpt-5"
          />
        </div>
      </div>

      {draft.probedModels.length > 0 ? (
        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground">
            已自动探测模型（点击主页刷新可更新，支持移除单项）：
          </span>
          <div className="flex flex-wrap gap-1.5">
            {draft.probedModels.map((modelId) => (
              <span
                key={modelId}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs text-foreground"
              >
                <span>{modelId}</span>
                <button
                  type="button"
                  aria-label={`移除已探测模型 ${modelId}`}
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() =>
                    onChangeDraft({
                      ...draft,
                      probedModels: draft.probedModels.filter((item) => item !== modelId)
                    })
                  }
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="coco-api-token-key">
          {draft.editingId ? 'API 令牌（留空则保留当前已加密密钥）' : 'API 令牌'}
        </Label>
        <div className="relative flex items-center">
          <Input
            id="coco-api-token-key"
            type={showKey ? 'text' : 'password'}
            autoComplete="off"
            value={draft.apiKey}
            onChange={(event) => {
              const nextKey = event.target.value
              const hasNewKey = Boolean(nextKey.trim())
              keyBindingRef.current = hasNewKey
                ? {
                    provider: draft.provider,
                    endpoint: resolveEffectiveApiEndpoint(draft.provider, draft.baseUrl)
                  }
                : null
              // 更换密钥即清空旧账号探测目录，独立保留手工模型
              onChangeDraft({
                ...draft,
                apiKey: nextKey,
                ...(hasNewKey ? { probedModels: [] } : {})
              })
            }}
            placeholder={draft.editingId ? '留空保持不变，或输入新令牌替换' : 'sk-...'}
          />
          <button
            type="button"
            onClick={onToggleShowKey}
            aria-label={showKey ? '隐藏 API 令牌' : '显示 API 令牌'}
            className="absolute right-2.5 text-muted-foreground hover:text-foreground"
          >
            {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          取消
        </Button>
        <Button type="button" size="sm" disabled={saving} onClick={onSave}>
          {draft.editingId ? '保存修改' : '加密保存令牌'}
        </Button>
      </div>
    </div>
  )
}
