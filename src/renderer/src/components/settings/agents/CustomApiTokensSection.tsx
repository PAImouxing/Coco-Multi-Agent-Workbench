import { useEffect, useState } from 'react'
import { Eye, EyeOff, KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import {
  CUSTOM_API_TOKEN_DEFAULT_BASE_URL,
  CUSTOM_API_TOKEN_PROVIDER_LABELS,
  CUSTOM_API_TOKEN_PROVIDERS,
  isCustomApiTokenProvider,
  normalizeCustomApiTokenModels,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary,
  type LegacyLocalCustomApiToken
} from '../../../../../shared/api-tokens/custom-api-tokens'

export type { CustomApiTokenProvider, CustomApiTokenSummary }

const LEGACY_STORAGE_KEY = 'coco:custom-api-tokens:v1'

type DraftState = {
  editingId: string | null
  name: string
  provider: CustomApiTokenProvider
  baseUrl: string
  apiKey: string
  modelsText: string
}

function createEmptyDraft(): DraftState {
  return {
    editingId: null,
    name: '',
    provider: 'openai',
    baseUrl: CUSTOM_API_TOKEN_DEFAULT_BASE_URL.openai,
    apiKey: '',
    modelsText: ''
  }
}

function readLegacyTokens(): LegacyLocalCustomApiToken[] {
  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(
      (item): item is LegacyLocalCustomApiToken =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as LegacyLocalCustomApiToken).name === 'string' &&
        typeof (item as LegacyLocalCustomApiToken).apiKey === 'string' &&
        isCustomApiTokenProvider((item as LegacyLocalCustomApiToken).provider)
    )
  } catch {
    return []
  }
}

export function CustomApiTokensSection(): React.JSX.Element {
  const [tokens, setTokens] = useState<CustomApiTokenSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [showKey, setShowKey] = useState(false)

  useEffect(() => {
    let active = true
    const api = window.api?.customApiTokens
    if (!api) {
      setLoading(false)
      return
    }
    void (async () => {
      try {
        const legacy = readLegacyTokens()
        const loaded = legacy.length > 0 ? await api.migrateLegacy(legacy) : await api.list()
        if (legacy.length > 0) {
          try {
            window.localStorage.removeItem(LEGACY_STORAGE_KEY)
          } catch {
            // Ignore storage cleanup errors after migration succeeded.
          }
        }
        if (active) {
          setTokens(loaded)
        }
      } catch (error) {
        if (active) {
          toast.error(error instanceof Error ? error.message : '读取加密 API 令牌失败')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const handleOpenAdd = (): void => {
    setShowKey(false)
    setDraft(createEmptyDraft())
  }

  const handleOpenEdit = (entry: CustomApiTokenSummary): void => {
    setShowKey(false)
    setDraft({
      editingId: entry.id,
      name: entry.name,
      provider: entry.provider,
      baseUrl: entry.baseUrl,
      apiKey: '',
      modelsText: entry.models.join(', ')
    })
  }

  const handleSaveDraft = async (): Promise<void> => {
    if (!draft || saving) {
      return
    }
    const api = window.api?.customApiTokens
    if (!api) {
      toast.error('当前运行环境未挂载主进程加密密钥库')
      return
    }
    const name = draft.name.trim()
    const apiKey = draft.apiKey.trim()
    const baseUrl = draft.baseUrl.trim()
    const { defaultModel, models } = normalizeCustomApiTokenModels(draft.modelsText)
    if (!name) {
      toast.error('请填写配置名称')
      return
    }
    if (!draft.editingId && !apiKey) {
      toast.error('请填写 API 令牌')
      return
    }
    setSaving(true)
    try {
      const saved = await api.save({
        ...(draft.editingId ? { id: draft.editingId } : {}),
        name,
        provider: draft.provider,
        baseUrl,
        ...(apiKey ? { apiKey } : {}),
        defaultModel,
        models
      })
      setTokens((prev) =>
        draft.editingId
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [...prev, saved]
      )
      toast.success(
        draft.editingId ? `已更新加密 API 令牌「${name}」` : `已加密保存 API 令牌「${name}」`
      )
      setDraft(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存自定义 API 令牌失败')
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (id: string, enabled: boolean): Promise<void> => {
    const api = window.api?.customApiTokens
    if (!api) {
      return
    }
    try {
      const next = await api.toggle(id, enabled)
      setTokens(next)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新令牌状态失败')
    }
  }

  const handleDelete = async (entry: CustomApiTokenSummary): Promise<void> => {
    const api = window.api?.customApiTokens
    if (!api) {
      return
    }
    try {
      const next = await api.delete(entry.id)
      setTokens(next)
      if (draft?.editingId === entry.id) {
        setDraft(null)
      }
      toast.success(`已删除「${entry.name}」`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除令牌失败')
    }
  }

  return (
    <SettingsGroup
      title="自定义 API 令牌"
      description="支持官方公开 API 或标准 OpenAI 兼容端点（如 DeepSeek、Qwen、本地 Ollama）。密钥由主进程系统密钥库（Windows DPAPI）加密落盘，可供 Bot 团队流水线直接调用。"
      action={
        <Button type="button" variant="outline" size="sm" onClick={handleOpenAdd}>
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
                placeholder="例如：DeepSeek 个人令牌 / OpenAI 官方"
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
                    baseUrl: CUSTOM_API_TOKEN_DEFAULT_BASE_URL[nextProvider]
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
                onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coco-api-token-model">可用模型 ID（支持逗号分隔多个）</Label>
              <Input
                id="coco-api-token-model"
                value={draft.modelsText}
                onChange={(event) => setDraft({ ...draft, modelsText: event.target.value })}
                placeholder="例如：deepseek-chat, deepseek-reasoner 或 gpt-5"
              />
            </div>
          </div>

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
                onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
                placeholder={draft.editingId ? '留空保持不变，或输入新令牌替换' : 'sk-...'}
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
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSaveDraft()}
            >
              {draft.editingId ? '保存修改' : '加密保存令牌'}
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div
          data-settings-row=""
          className="flex items-center gap-2.5 py-4 text-sm text-muted-foreground"
        >
          <KeyRound className="size-4 shrink-0 text-muted-foreground/80" />
          <span>正在读取本机加密 API 令牌…</span>
        </div>
      ) : tokens.length === 0 && !draft ? (
        <div
          data-settings-row=""
          className="flex items-center justify-between gap-3 py-4 text-sm text-muted-foreground"
        >
          <div className="flex items-center gap-2.5">
            <KeyRound className="size-4 shrink-0 text-muted-foreground/80" />
            <span>
              尚未添加自定义 API 令牌，点击右上角按钮即可新增（零 CLI 也能运行 Bot 团队）。
            </span>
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
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium text-foreground">{entry.name}</span>
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {CUSTOM_API_TOKEN_PROVIDER_LABELS[entry.provider]}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3" />
                  DPAPI 加密
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span className="font-mono">{entry.maskedApiKey}</span>
                {entry.models.length > 0 ? <span>模型：{entry.models.join(' · ')}</span> : null}
                {entry.baseUrl ? <span className="truncate">{entry.baseUrl}</span> : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Switch
                checked={entry.enabled}
                onCheckedChange={(checked) => void handleToggle(entry.id, checked)}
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
                onClick={() => void handleDelete(entry)}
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
