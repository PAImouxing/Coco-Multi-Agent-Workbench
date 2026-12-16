import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { useCocoApiTokensStore } from '@/components/coco-codex-shell/coco-api-tokens-client'
import {
  CUSTOM_API_TOKEN_DEFAULT_BASE_URL,
  CUSTOM_API_TOKEN_PROVIDER_LABELS,
  normalizeCustomApiTokenModels,
  resolveEffectiveApiEndpoint,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary
} from '../../../../../shared/api-tokens/custom-api-tokens'
import {
  CustomApiTokenDraftForm,
  type ApiTokenDraftState,
  type KeyBindingTarget
} from './CustomApiTokenDraftForm'

export type { CustomApiTokenProvider, CustomApiTokenSummary }

function createEmptyDraft(): ApiTokenDraftState {
  return {
    editingId: null,
    name: '',
    provider: 'openai',
    baseUrl: CUSTOM_API_TOKEN_DEFAULT_BASE_URL.openai,
    apiKey: '',
    probedModels: [],
    manualModelsText: ''
  }
}

export function CustomApiTokensSection(): React.JSX.Element {
  const tokens = useCocoApiTokensStore((s) => s.tokens)
  const loading = useCocoApiTokensStore((s) => s.loading)
  const loaded = useCocoApiTokensStore((s) => s.loaded)
  const loadError = useCocoApiTokensStore((s) => s.error)
  const legacyMigrationSkipped = useCocoApiTokensStore((s) => s.legacyMigrationSkipped)
  const ensureLoaded = useCocoApiTokensStore((s) => s.ensureLoaded)
  const setTokens = useCocoApiTokensStore((s) => s.setTokens)
  const clearLegacyMigrationPending = useCocoApiTokensStore((s) => s.clearLegacyMigrationPending)
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState<ApiTokenDraftState | null>(null)
  const [showKey, setShowKey] = useState(false)
  const keyBindingRef = useRef<KeyBindingTarget | null>(null)

  useEffect(() => {
    void ensureLoaded()
  }, [ensureLoaded])

  useEffect(() => {
    if (loadError) {
      toast.error(loadError)
    }
  }, [loadError])

  const handleOpenAdd = (): void => {
    setShowKey(false)
    keyBindingRef.current = null
    setDraft(createEmptyDraft())
  }

  const handleOpenEdit = (entry: CustomApiTokenSummary): void => {
    setShowKey(false)
    keyBindingRef.current = null
    const hasExplicitManual = entry.manualModels !== undefined
    const manualList = hasExplicitManual ? (entry.manualModels ?? []) : entry.models
    const manualSet = new Set(manualList)
    setDraft({
      editingId: entry.id,
      name: entry.name,
      provider: entry.provider,
      baseUrl: entry.baseUrl,
      apiKey: '',
      probedModels: hasExplicitManual ? entry.models.filter((item) => !manualSet.has(item)) : [],
      manualModelsText: manualList.join(', ')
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
    const [name, apiKey, baseUrl] = [draft.name.trim(), draft.apiKey.trim(), draft.baseUrl.trim()]
    const effectiveEndpoint = resolveEffectiveApiEndpoint(draft.provider, baseUrl)
    if (apiKey) {
      const bound = keyBindingRef.current
      if (
        !effectiveEndpoint ||
        !bound ||
        bound.provider !== draft.provider ||
        bound.endpoint !== effectiveEndpoint
      ) {
        keyBindingRef.current = null
        setDraft({ ...draft, apiKey: '' })
        toast.error('接口协议或生效服务地址已变更，为防止密钥发往新服务，请重新填写 API 令牌')
        return
      }
    }
    const finalManualModels = normalizeCustomApiTokenModels(draft.manualModelsText).models
    const { defaultModel, models } = normalizeCustomApiTokenModels([
      ...draft.probedModels,
      ...finalManualModels
    ])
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
        models,
        manualModels: finalManualModels
      })
      const currentTokens = useCocoApiTokensStore.getState().tokens
      const nextTokens = currentTokens.some((item) => item.id === saved.id)
        ? currentTokens.map((item) => (item.id === saved.id ? saved : item))
        : [...currentTokens, saved]
      setTokens(nextTokens)
      toast.success(
        draft.editingId ? `已更新加密 API 令牌「${name}」` : `已加密保存 API 令牌「${name}」`
      )
      keyBindingRef.current = null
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
      setTokens(await api.toggle(id, enabled))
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
      setTokens(await api.delete(entry.id))
      if (draft?.editingId === entry.id) {
        keyBindingRef.current = null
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
      description="支持官方公开 API 或标准 OpenAI 兼容端点（如 DeepSeek、Qwen、本地 Ollama）。密钥由主进程系统密钥库（Windows DPAPI）加密落盘，可供主页直连对话与 Bot 团队流水线调用。"
      action={
        <Button type="button" variant="outline" size="sm" onClick={handleOpenAdd}>
          <Plus className="size-3.5" />
          添加自定义 API 令牌
        </Button>
      }
    >
      {legacyMigrationSkipped.length > 0 ? (
        <div
          data-settings-row=""
          role="alert"
          className="space-y-2 rounded-md border border-border bg-muted/50 p-3 text-xs text-foreground"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="size-3.5 shrink-0 text-destructive" />
              <span>
                有 {legacyMigrationSkipped.length} 条旧版 API
                配置因地址或字段不合规暂未自动迁移，已保留原记录防止丢失：
              </span>
            </div>
            <Button type="button" variant="outline" size="xs" onClick={clearLegacyMigrationPending}>
              我已手动重填并清理残留
            </Button>
          </div>
          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
            {legacyMigrationSkipped.map((item) => (
              <li key={`${item.index}-${item.name}`}>
                {item.name}
                {item.baseUrl ? `（${item.baseUrl}）` : ''}：{item.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {draft ? (
        <CustomApiTokenDraftForm
          draft={draft}
          saving={saving}
          showKey={showKey}
          keyBindingRef={keyBindingRef}
          onChangeDraft={setDraft}
          onToggleShowKey={() => setShowKey((prev) => !prev)}
          onCancel={() => {
            keyBindingRef.current = null
            setDraft(null)
          }}
          onSave={() => void handleSaveDraft()}
        />
      ) : null}

      {loading && !loaded ? (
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
              尚未添加自定义 API 令牌，点击右上角按钮即可新增（零 CLI 也能直连对话与运行 Bot
              团队）。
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
