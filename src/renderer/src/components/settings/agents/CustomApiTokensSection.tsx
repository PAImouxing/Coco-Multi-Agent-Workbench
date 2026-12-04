import { useState } from 'react'
import { Eye, EyeOff, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'

export type CustomApiTokenProvider = 'openai' | 'anthropic' | 'google' | 'openai-compatible'

export type CustomApiTokenEntry = {
  id: string
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey: string
  defaultModel: string
  enabled: boolean
}

const STORAGE_KEY = 'coco:custom-api-tokens:v1'

const PROVIDER_LABELS: Record<CustomApiTokenProvider, string> = {
  openai: 'OpenAI 官方 API',
  anthropic: 'Anthropic 官方 API',
  google: 'Google Gemini 官方 API',
  'openai-compatible': 'OpenAI 兼容官方端点'
}

const PROVIDER_DEFAULT_BASE_URL: Record<CustomApiTokenProvider, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  google: 'https://generativelanguage.googleapis.com',
  'openai-compatible': ''
}

function loadTokens(): CustomApiTokenEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(
      (item): item is CustomApiTokenEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as CustomApiTokenEntry).id === 'string' &&
        typeof (item as CustomApiTokenEntry).name === 'string'
    )
  } catch {
    return []
  }
}

function saveTokens(tokens: CustomApiTokenEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens))
  } catch {
    // Ignore storage quota or access errors.
  }
}

function maskApiKey(key: string): string {
  const trimmed = key.trim()
  if (trimmed.length <= 8) {
    return '••••••••'
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`
}

type DraftState = {
  editingId: string | null
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey: string
  defaultModel: string
}

function createEmptyDraft(): DraftState {
  return {
    editingId: null,
    name: '',
    provider: 'openai',
    baseUrl: PROVIDER_DEFAULT_BASE_URL.openai,
    apiKey: '',
    defaultModel: ''
  }
}

export function CustomApiTokensSection(): React.JSX.Element {
  const [tokens, setTokens] = useState<CustomApiTokenEntry[]>(() => loadTokens())
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [showKey, setShowKey] = useState(false)

  const commitTokens = (next: CustomApiTokenEntry[]): void => {
    setTokens(next)
    saveTokens(next)
  }

  const handleOpenAdd = (): void => {
    setShowKey(false)
    setDraft(createEmptyDraft())
  }

  const handleOpenEdit = (entry: CustomApiTokenEntry): void => {
    setShowKey(false)
    setDraft({
      editingId: entry.id,
      name: entry.name,
      provider: entry.provider,
      baseUrl: entry.baseUrl,
      apiKey: entry.apiKey,
      defaultModel: entry.defaultModel
    })
  }

  const handleSaveDraft = (): void => {
    if (!draft) {
      return
    }
    const name = draft.name.trim()
    const apiKey = draft.apiKey.trim()
    const baseUrl = draft.baseUrl.trim()
    const defaultModel = draft.defaultModel.trim()
    if (!name) {
      toast.error('请填写配置名称')
      return
    }
    if (!apiKey) {
      toast.error('请填写 API 令牌')
      return
    }

    if (draft.editingId) {
      const next = tokens.map((item) =>
        item.id === draft.editingId
          ? {
              ...item,
              name,
              provider: draft.provider,
              baseUrl,
              apiKey,
              defaultModel
            }
          : item
      )
      commitTokens(next)
      toast.success(`已更新自定义 API 令牌「${name}」`)
    } else {
      const id = createNonSecureContextUuid()
      commitTokens([
        ...tokens,
        {
          id,
          name,
          provider: draft.provider,
          baseUrl,
          apiKey,
          defaultModel,
          enabled: true
        }
      ])
      toast.success(`已添加自定义 API 令牌「${name}」`)
    }
    setDraft(null)
  }

  const handleToggle = (id: string, enabled: boolean): void => {
    commitTokens(tokens.map((item) => (item.id === id ? { ...item, enabled } : item)))
  }

  const handleDelete = (entry: CustomApiTokenEntry): void => {
    commitTokens(tokens.filter((item) => item.id !== entry.id))
    if (draft?.editingId === entry.id) {
      setDraft(null)
    }
    toast.success(`已删除「${entry.name}」`)
  }

  return (
    <SettingsGroup
      title="自定义 API 令牌"
      description="仅支持官方公开 API / SDK 或标准 OpenAI 兼容官方端点，令牌仅保存在本机。"
      action={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleOpenAdd}
          className="gap-1.5"
        >
          <Plus className="size-3.5" />
          添加自定义 API 令牌
        </Button>
      }
    >
      {draft ? (
        <div data-settings-row="" className="space-y-4 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="coco-api-token-name">配置名称</Label>
              <Input
                id="coco-api-token-name"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="例如：OpenAI 个人令牌"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coco-api-token-provider">提供方协议</Label>
              <select
                id="coco-api-token-provider"
                value={draft.provider}
                onChange={(event) => {
                  const nextProvider = event.target.value as CustomApiTokenProvider
                  setDraft({
                    ...draft,
                    provider: nextProvider,
                    baseUrl: PROVIDER_DEFAULT_BASE_URL[nextProvider]
                  })
                }}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {(Object.keys(PROVIDER_LABELS) as CustomApiTokenProvider[]).map((key) => (
                  <option key={key} value={key}>
                    {PROVIDER_LABELS[key]}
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
                onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coco-api-token-model">默认模型 ID（可选）</Label>
              <Input
                id="coco-api-token-model"
                value={draft.defaultModel}
                onChange={(event) => setDraft({ ...draft, defaultModel: event.target.value })}
                placeholder="例如：gpt-5 / claude-sonnet-4-6"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="coco-api-token-key">API 令牌</Label>
            <div className="relative flex items-center">
              <Input
                id="coco-api-token-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                value={draft.apiKey}
                onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
                placeholder="sk-..."
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? '隐藏 API 令牌' : '显示 API 令牌'}
                className="absolute right-2.5 text-muted-foreground hover:text-foreground"
              >
                {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              取消
            </Button>
            <Button type="button" size="sm" onClick={handleSaveDraft}>
              {draft.editingId ? '保存修改' : '保存令牌'}
            </Button>
          </div>
        </div>
      ) : null}

      {tokens.length === 0 && !draft ? (
        <div
          data-settings-row=""
          className="flex items-center justify-between gap-3 py-4 text-sm text-muted-foreground"
        >
          <div className="flex items-center gap-2.5">
            <KeyRound className="size-4 shrink-0 text-muted-foreground/80" />
            <span>尚未添加自定义 API 令牌，点击右上角按钮即可新增。</span>
          </div>
        </div>
      ) : (
        tokens.map((entry) => (
          <div
            key={entry.id}
            data-settings-row=""
            className="flex items-center justify-between gap-3 py-3.5"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium text-foreground">{entry.name}</span>
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {PROVIDER_LABELS[entry.provider]}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span className="font-mono">{maskApiKey(entry.apiKey)}</span>
                {entry.defaultModel ? <span>模型：{entry.defaultModel}</span> : null}
                {entry.baseUrl ? <span className="truncate">{entry.baseUrl}</span> : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Switch
                checked={entry.enabled}
                onCheckedChange={(checked) => handleToggle(entry.id, checked)}
                aria-label={`启用 ${entry.name}`}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => handleOpenEdit(entry)}
                aria-label={`编辑 ${entry.name}`}
              >
                <Pencil className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => handleDelete(entry)}
                aria-label={`删除 ${entry.name}`}
              >
                <Trash2 className="size-3.5 text-destructive" />
              </Button>
            </div>
          </div>
        ))
      )}
    </SettingsGroup>
  )
}
