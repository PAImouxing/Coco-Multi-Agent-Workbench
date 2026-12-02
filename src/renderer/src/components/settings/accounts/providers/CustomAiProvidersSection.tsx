import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  Sparkles,
  Trash2,
  XCircle
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  CustomAiAuthMode,
  CustomAiConnectivityTestResult,
  CustomAiProviderConfig
} from '../../../../../../shared/agent-accounts/custom-ai-providers'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { SettingsGroup } from '../../section-layout/SettingsGroup'

type DraftState = {
  id: string | null
  name: string
  baseUrl: string
  authMode: CustomAiAuthMode
  apiKey: string
  customHeaderName: string
  model: string
}

function createEmptyDraft(): DraftState {
  return {
    id: null,
    name: '',
    baseUrl: '',
    authMode: 'api-key',
    apiKey: '',
    customHeaderName: 'x-api-key',
    model: ''
  }
}

function authModeLabel(mode: CustomAiAuthMode): string {
  if (mode === 'custom-header') {
    return '自定义请求头'
  }
  if (mode === 'none') {
    return '无密钥（本地服务）'
  }
  return 'API 密钥'
}

function generateProviderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `custom-ai-${crypto.randomUUID()}`
  }
  return `custom-ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function CustomAiProvidersSection(): React.JSX.Element {
  const api = window.api?.customAiProviders
  const [providers, setProviders] = useState<CustomAiProviderConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [editorOpen, setEditorOpen] = useState(false)
  const [draft, setDraft] = useState<DraftState>(createEmptyDraft)
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [draftTesting, setDraftTesting] = useState(false)
  const [draftTestResult, setDraftTestResult] = useState<CustomAiConnectivityTestResult | null>(
    null
  )
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({})
  const [testResults, setTestResults] = useState<Record<string, CustomAiConnectivityTestResult>>({})

  useEffect(() => {
    if (!api) {
      setLoading(false)
      return
    }
    let cancelled = false
    void api
      .list()
      .then((list) => {
        if (!cancelled) {
          setProviders(list)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [api])

  const openCreateForm = (): void => {
    setDraft(createEmptyDraft())
    setShowKey(false)
    setDraftTestResult(null)
    setEditorOpen(true)
  }

  const openEditForm = (provider: CustomAiProviderConfig): void => {
    setDraft({
      id: provider.id,
      name: provider.name,
      baseUrl: provider.baseUrl,
      authMode: provider.authMode,
      apiKey: provider.apiKey,
      customHeaderName: provider.customHeaderName ?? 'x-api-key',
      model: provider.model ?? ''
    })
    setShowKey(false)
    setDraftTestResult(testResults[provider.id] ?? null)
    setEditorOpen(true)
  }

  const closeForm = (): void => {
    setEditorOpen(false)
    setDraft(createEmptyDraft())
    setDraftTestResult(null)
    setShowKey(false)
  }

  const handleTestDraft = async (): Promise<void> => {
    if (!api) {
      toast.error('当前环境不支持桌面端连通性检测')
      return
    }
    setDraftTesting(true)
    setDraftTestResult(null)
    try {
      const result = await api.testConnection({
        name: draft.name.trim() || undefined,
        baseUrl: draft.baseUrl.trim(),
        authMode: draft.authMode,
        apiKey: draft.apiKey.trim(),
        customHeaderName:
          draft.authMode === 'custom-header' ? draft.customHeaderName.trim() || 'x-api-key' : undefined,
        model: draft.model.trim() || undefined
      })
      setDraftTestResult(result)
      if (result.ok) {
        toast.success(result.message)
      } else {
        toast.error(result.message)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '检测连通性失败'
      setDraftTestResult({
        ok: false,
        latencyMs: 0,
        message,
        checkedAt: Date.now()
      })
      toast.error(message)
    } finally {
      setDraftTesting(false)
    }
  }

  const handleSaveDraft = async (): Promise<void> => {
    if (!api) {
      toast.error('当前环境不支持保存自定义 AI 配置')
      return
    }
    const name = draft.name.trim()
    const baseUrl = draft.baseUrl.trim()
    const apiKey = draft.apiKey.trim()
    if (!name) {
      toast.error('请填写自定义 AI 名称')
      return
    }
    if (!baseUrl) {
      toast.error('请填写接口地址（Base URL）')
      return
    }
    if (draft.authMode !== 'none' && !apiKey) {
      toast.error('请填写 API 密钥')
      return
    }
    setSaving(true)
    try {
      const id = draft.id ?? generateProviderId()
      const next = await api.upsert({
        id,
        name,
        baseUrl,
        authMode: draft.authMode,
        apiKey: draft.authMode === 'none' ? '' : apiKey,
        customHeaderName:
          draft.authMode === 'custom-header' ? draft.customHeaderName.trim() || 'x-api-key' : undefined,
        model: draft.model.trim() || undefined
      })
      setProviders(next)
      if (draftTestResult) {
        setTestResults((prev) => ({ ...prev, [id]: draftTestResult }))
      }
      toast.success(draft.id ? `已更新「${name}」` : `已添加「${name}」`)
      closeForm()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleTestProvider = async (provider: CustomAiProviderConfig): Promise<void> => {
    if (!api) {
      toast.error('当前环境不支持桌面端连通性检测')
      return
    }
    setTestingIds((prev) => ({ ...prev, [provider.id]: true }))
    try {
      const result = await api.testConnection({
        name: provider.name,
        baseUrl: provider.baseUrl,
        authMode: provider.authMode,
        apiKey: provider.apiKey,
        customHeaderName: provider.customHeaderName,
        model: provider.model
      })
      setTestResults((prev) => ({ ...prev, [provider.id]: result }))
      if (result.ok) {
        toast.success(`${provider.name}：${result.message}`)
      } else {
        toast.error(`${provider.name}：${result.message}`)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '检测连通性失败'
      setTestResults((prev) => ({
        ...prev,
        [provider.id]: {
          ok: false,
          latencyMs: 0,
          message,
          checkedAt: Date.now()
        }
      }))
      toast.error(`${provider.name}：${message}`)
    } finally {
      setTestingIds((prev) => ({ ...prev, [provider.id]: false }))
    }
  }

  const handleRemoveProvider = async (provider: CustomAiProviderConfig): Promise<void> => {
    if (!api) {
      return
    }
    try {
      const next = await api.remove(provider.id)
      setProviders(next)
      setTestResults((prev) => {
        const copy = { ...prev }
        delete copy[provider.id]
        return copy
      })
      if (draft.id === provider.id) {
        closeForm()
      }
      toast.success(`已删除「${provider.name}」`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除失败')
    }
  }

  return (
    <div id="accounts-custom-ai" className="scroll-mt-6">
      <SettingsGroup
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="size-4 text-muted-foreground" />
            自定义 AI
          </span>
        }
        description="添加你自己的 AI 服务，自由命名并选择 API 密钥等方式接入，支持一键检测连通性。"
        action={
          !editorOpen ? (
            <Button size="sm" variant="outline" onClick={openCreateForm} disabled={!api}>
              <Plus className="size-3.5" />
              添加自定义 AI
            </Button>
          ) : null
        }
        bodyClassName="space-y-4 py-4"
      >
        {!api ? (
          <div className="rounded-lg border border-dashed border-border/70 px-4 py-5 text-sm text-muted-foreground">
            自定义 AI 管理与连通性检测仅在桌面客户端可用。
          </div>
        ) : (
          <>
            {editorOpen ? (
              <div className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {draft.id ? '编辑自定义 AI' : '新增自定义 AI'}
                  </span>
                  <Badge variant="secondary">{authModeLabel(draft.authMode)}</Badge>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-ai-name">AI 名称</Label>
                    <Input
                      id="custom-ai-name"
                      placeholder="例如：DeepSeek、我的中转站"
                      value={draft.name}
                      onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="custom-ai-auth-mode">接入方式</Label>
                    <Select
                      value={draft.authMode}
                      onValueChange={(value) => {
                        if (value === 'api-key' || value === 'custom-header' || value === 'none') {
                          setDraft((prev) => ({ ...prev, authMode: value }))
                          setDraftTestResult(null)
                        }
                      }}
                    >
                      <SelectTrigger id="custom-ai-auth-mode" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="api-key">API 密钥（Bearer Token）</SelectItem>
                        <SelectItem value="custom-header">自定义请求头密钥</SelectItem>
                        <SelectItem value="none">无密钥（本地服务）</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="custom-ai-base-url">接口地址（Base URL）</Label>
                  <Input
                    id="custom-ai-base-url"
                    placeholder="https://api.openai.com/v1"
                    value={draft.baseUrl}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
                      setDraftTestResult(null)
                    }}
                  />
                </div>

                {draft.authMode === 'custom-header' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-ai-header-name">请求头名称</Label>
                    <Input
                      id="custom-ai-header-name"
                      placeholder="x-api-key"
                      value={draft.customHeaderName}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, customHeaderName: e.target.value }))
                      }
                    />
                  </div>
                ) : null}

                {draft.authMode !== 'none' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-ai-api-key">API 密钥</Label>
                    <div className="relative flex items-center">
                      <Input
                        id="custom-ai-api-key"
                        type={showKey ? 'text' : 'password'}
                        placeholder="粘贴你的 API 密钥（如 sk-...）"
                        value={draft.apiKey}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                          setDraftTestResult(null)
                        }}
                        className="pr-10"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 size-7 text-muted-foreground"
                        onClick={() => setShowKey((prev) => !prev)}
                        aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                      >
                        {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="custom-ai-model">测试模型名（可选）</Label>
                  <Input
                    id="custom-ai-model"
                    placeholder="例如：deepseek-chat / gpt-4o-mini（不支持 /models 接口时用于探测）"
                    value={draft.model}
                    onChange={(e) => setDraft((prev) => ({ ...prev, model: e.target.value }))}
                  />
                </div>

                {draftTestResult ? (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                      draftTestResult.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'border-destructive/30 bg-destructive/10 text-destructive'
                    }`}
                  >
                    {draftTestResult.ok ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span className="leading-relaxed">{draftTestResult.message}</span>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleTestDraft}
                    disabled={draftTesting || saving}
                  >
                    {draftTesting ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <PlugZap className="size-3.5" />
                    )}
                    检测连通性
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={closeForm}
                    disabled={saving || draftTesting}
                  >
                    取消
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveDraft}
                    disabled={saving || draftTesting}
                  >
                    {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    保存
                  </Button>
                </div>
              </div>
            ) : null}

            {loading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                正在加载自定义 AI 配置…
              </div>
            ) : providers.length === 0 ? (
              !editorOpen ? (
                <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-border/70 px-4 py-5 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="text-sm font-medium">还没有添加自定义 AI</div>
                    <div className="text-xs text-muted-foreground">
                      点击右侧按钮即可自定义 AI 名字、填入 API 密钥并测试接口连通性。
                    </div>
                  </div>
                  <Button size="sm" onClick={openCreateForm}>
                    <Plus className="size-3.5" />
                    立即添加
                  </Button>
                </div>
              ) : null
            ) : (
              <div className="space-y-2.5">
                {providers.map((provider) => {
                  const testing = Boolean(testingIds[provider.id])
                  const result = testResults[provider.id]
                  return (
                    <div
                      key={provider.id}
                      className="rounded-xl border border-border/80 bg-card/50 px-4 py-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">{provider.name}</span>
                            <Badge variant="secondary" className="gap-1 text-[11px] font-normal">
                              <KeyRound className="size-3" />
                              {authModeLabel(provider.authMode)}
                            </Badge>
                            {provider.model ? (
                              <Badge variant="outline" className="text-[11px] font-normal">
                                {provider.model}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            {provider.baseUrl}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleTestProvider(provider)}
                            disabled={testing}
                          >
                            {testing ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <PlugZap className="size-3.5" />
                            )}
                            检测连通性
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            onClick={() => openEditForm(provider)}
                            aria-label={`编辑 ${provider.name}`}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleRemoveProvider(provider)}
                            aria-label={`删除 ${provider.name}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {result ? (
                        <div
                          className={`mt-2.5 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                            result.ok
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-destructive/30 bg-destructive/10 text-destructive'
                          }`}
                        >
                          {result.ok ? (
                            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
                          ) : (
                            <XCircle className="mt-0.5 size-3.5 shrink-0" />
                          )}
                          <span className="leading-relaxed">{result.message}</span>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </SettingsGroup>
    </div>
  )
}
