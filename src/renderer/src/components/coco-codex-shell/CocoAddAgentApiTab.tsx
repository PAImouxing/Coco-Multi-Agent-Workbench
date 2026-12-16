import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Eye, EyeOff, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  normalizeCustomApiTokenModels,
  resolveEffectiveApiEndpoint,
  validateCustomApiBaseUrl,
  type CustomApiTokenProvider,
  type CustomApiTokenSummary
} from '../../../../shared/api-tokens/custom-api-tokens'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { openCocoAgentSettings, useCocoApiTokensStore } from './coco-api-tokens-client'
import {
  API_PROTOCOL_CHOICES,
  CocoAddAgentModelTags,
  CocoExistingApiTokensStrip,
  KNOWN_DEFAULT_API_URLS,
  type ApiProtocolChoice
} from './CocoExistingApiTokensStrip'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export function CocoAddAgentApiTab(props: { onClose: () => void }): React.JSX.Element {
  const tokens = useCocoApiTokensStore((s) => s.tokens)
  const addedApiTokenIds = useCocoCodexShellStore((s) => s.addedApiTokenIds)
  const addApiTokenAgent = useCocoCodexShellStore((s) => s.addApiTokenAgent)

  const [provider, setProvider] = useState<CustomApiTokenProvider>('openai-compatible')
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState(API_PROTOCOL_CHOICES[0].defaultBaseUrl)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [probedModels, setProbedModels] = useState<string[]>([])
  const [manualModels, setManualModels] = useState<string[]>([])
  const [manualModel, setManualModel] = useState('')
  const [probing, setProbing] = useState(false)
  const [probeBanner, setProbeBanner] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null
  )
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const probeSeqRef = useRef(0)
  const keyBindingRef = useRef<{
    provider: CustomApiTokenProvider
    endpoint: string | null
  } | null>(null)

  const allModels = useMemo(
    () => normalizeCustomApiTokenModels([...probedModels, ...manualModels]).models,
    [probedModels, manualModels]
  )

  useEffect(() => {
    void useCocoApiTokensStore.getState().ensureLoaded()
  }, [])

  const availableExistingTokens = useMemo(
    () => tokens.filter((token) => token.enabled && !addedApiTokenIds.includes(token.id)),
    [tokens, addedApiTokenIds]
  )
  const activeChoice =
    API_PROTOCOL_CHOICES.find((item) => item.provider === provider) ?? API_PROTOCOL_CHOICES[0]

  const isKeyBound = (cleanUrl: string): boolean => {
    const endpoint = resolveEffectiveApiEndpoint(provider, cleanUrl)
    const bound = keyBindingRef.current
    return Boolean(endpoint && bound && bound.provider === provider && bound.endpoint === endpoint)
  }

  const invalidateProbe = (clearProbed: boolean): void => {
    probeSeqRef.current += 1
    setProbing(false)
    setProbeBanner(null)
    if (clearProbed) {
      setProbedModels([])
    }
  }

  const handleSelectProtocol = (choice: ApiProtocolChoice): void => {
    if (choice.provider === provider) {
      return
    }
    invalidateProbe(true)
    setFormError(null)
    setProvider(choice.provider)
    // 切换协议必须清空已填明文密钥，严防原厂密钥误发往另一家服务
    setApiKey('')
    keyBindingRef.current = null
    const trimmed = baseUrl.trim()
    const nextUrl =
      !trimmed || KNOWN_DEFAULT_API_URLS.has(trimmed) ? choice.defaultBaseUrl : trimmed
    setBaseUrl(nextUrl)
  }

  const handleBaseUrlChange = (nextUrl: string): void => {
    setBaseUrl(nextUrl)
    setFormError(null)
    // 任何地址变更（含同域名改路径）都作废并清空已探测目录，保留手工模型
    invalidateProbe(true)
    const nextEffectiveEndpoint = resolveEffectiveApiEndpoint(provider, nextUrl)
    if (
      apiKey.trim() &&
      (!keyBindingRef.current ||
        keyBindingRef.current.provider !== provider ||
        keyBindingRef.current.endpoint !== nextEffectiveEndpoint)
    ) {
      setApiKey('')
      keyBindingRef.current = null
    }
  }

  const handleQuickAddExisting = (token: CustomApiTokenSummary): void => {
    addApiTokenAgent(token.id, { defaultModel: token.defaultModel || token.models[0] })
    toast.success(`已将「${token.name}」加入侧边栏`)
  }

  const handleAddManualModels = (): void => {
    const clean = manualModel.trim()
    if (!clean) {
      return
    }
    const { models } = normalizeCustomApiTokenModels([...manualModels, ...clean.split(/[\n,，]+/)])
    setManualModels(models)
    setManualModel('')
    setFormError(null)
  }

  const handleProbeModels = async (): Promise<void> => {
    const api = window.api?.customApiTokens
    if (!api) {
      return setProbeBanner({ tone: 'error', text: '当前运行环境未挂载主进程 API 探测通道' })
    }
    const cleanUrl = baseUrl.trim()
    const cleanKey = apiKey.trim()
    const urlCheck = validateCustomApiBaseUrl(cleanUrl)
    if (!urlCheck.ok) {
      return setProbeBanner({ tone: 'error', text: urlCheck.error })
    }
    if (!cleanKey) {
      return setProbeBanner({ tone: 'error', text: '请先填写 API 令牌后再测试连接' })
    }
    if (!isKeyBound(cleanUrl)) {
      setApiKey('')
      keyBindingRef.current = null
      return setProbeBanner({
        tone: 'error',
        text: '接口协议或生效地址已变更，为防止密钥发往新主机，请重新填写 API 令牌'
      })
    }

    const seq = ++probeSeqRef.current
    setProbing(true)
    setProbeBanner(null)
    try {
      const res = await api.probeModels({ provider, baseUrl: cleanUrl, apiKey: cleanKey })
      if (seq !== probeSeqRef.current) {
        return
      }
      if (!res.ok) {
        return setProbeBanner({
          tone: 'error',
          text: res.error || '连接失败，请检查地址与令牌权限'
        })
      }
      setProbedModels(normalizeCustomApiTokenModels(res.models).models)
      setProbeBanner({
        tone: 'ok',
        text:
          res.models.length > 0
            ? `连接成功，检测到 ${res.models.length} 个可用模型`
            : '连接成功，但接口未返回模型列表，可在下方手动补充模型 ID'
      })
    } catch (err) {
      if (seq === probeSeqRef.current) {
        setProbeBanner({
          tone: 'error',
          text: err instanceof Error ? err.message : '测试连接失败，请稍后重试'
        })
      }
    } finally {
      if (seq === probeSeqRef.current) {
        setProbing(false)
      }
    }
  }

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (saving) {
      return
    }
    const api = window.api?.customApiTokens
    if (!api) {
      return setFormError('当前运行环境未挂载主进程加密密钥库')
    }
    const [cleanName, cleanUrl, cleanKey] = [name.trim(), baseUrl.trim(), apiKey.trim()]
    if (!cleanName) {
      return setFormError('请填写代理名称')
    }
    const urlCheck = validateCustomApiBaseUrl(cleanUrl)
    if (!urlCheck.ok) {
      return setFormError(urlCheck.error)
    }
    if (!cleanKey) {
      return setFormError('请填写 API 令牌')
    }
    if (!isKeyBound(cleanUrl)) {
      setApiKey('')
      keyBindingRef.current = null
      return setFormError('接口协议或生效地址已变更，为防止密钥发往新主机，请重新填写 API 令牌')
    }

    const finalManual = normalizeCustomApiTokenModels(
      manualModel.trim() ? [...manualModels, ...manualModel.trim().split(/[\n,，]+/)] : manualModels
    ).models
    const merged = normalizeCustomApiTokenModels([...probedModels, ...finalManual])
    setSaving(true)
    setFormError(null)
    try {
      const saved = await api.save({
        name: cleanName,
        provider,
        baseUrl: urlCheck.normalizedUrl,
        apiKey: cleanKey,
        defaultModel: merged.defaultModel,
        models: merged.models,
        manualModels: finalManual,
        enabled: true
      })
      const cur = useCocoApiTokensStore.getState().tokens
      const next = cur.some((t) => t.id === saved.id)
        ? cur.map((t) => (t.id === saved.id ? saved : t))
        : [...cur, saved]
      useCocoApiTokensStore.getState().setTokens(next)
      addApiTokenAgent(saved.id, { defaultModel: saved.defaultModel || merged.models[0] })
      toast.success(`已加密保存并添加「${saved.name}」`)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存 API 令牌失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="coco-add-agent-api-form" onSubmit={(e) => void handleSubmit(e)}>
      <div className="coco-add-agent-body">
        <CocoExistingApiTokensStrip
          tokens={availableExistingTokens}
          onQuickAdd={handleQuickAddExisting}
        />

        <div className="coco-add-agent-field">
          <span className="coco-v2-field-label">接口协议</span>
          <div className="coco-add-agent-protocol-row">
            {API_PROTOCOL_CHOICES.map((choice) => (
              <button
                key={choice.provider}
                type="button"
                className="coco-add-agent-protocol-pill"
                data-active={provider === choice.provider ? 'true' : 'false'}
                onClick={() => handleSelectProtocol(choice)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>

        <div className="coco-add-agent-form-grid">
          <div className="coco-add-agent-field">
            <label className="coco-v2-field-label" htmlFor="coco-api-agent-name">
              代理名称
            </label>
            <input
              id="coco-api-agent-name"
              className="coco-v2-input"
              placeholder="例如：DeepSeek / Claude 中转"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setFormError(null)
              }}
            />
          </div>
          <div className="coco-add-agent-field">
            <label className="coco-v2-field-label" htmlFor="coco-api-agent-url">
              Base URL
            </label>
            <input
              id="coco-api-agent-url"
              className="coco-v2-input"
              placeholder={activeChoice.placeholder}
              value={baseUrl}
              onChange={(e) => handleBaseUrlChange(e.target.value)}
            />
          </div>
        </div>

        <div className="coco-add-agent-field">
          <label className="coco-v2-field-label" htmlFor="coco-api-agent-key">
            API 令牌（主进程 DPAPI 加密存储）
          </label>
          <div className="coco-add-agent-key-wrap">
            <input
              id="coco-api-agent-key"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              className="coco-v2-input coco-add-agent-key-input"
              placeholder="粘贴官方或中转站 API Key"
              value={apiKey}
              onChange={(e) => {
                const nextKey = e.target.value
                setApiKey(nextKey)
                setFormError(null)
                // 密钥变更即清空旧探测模型目录，独立保留手工模型
                invalidateProbe(true)
                keyBindingRef.current = nextKey.trim()
                  ? { provider, endpoint: resolveEffectiveApiEndpoint(provider, baseUrl) }
                  : null
              }}
            />
            <button
              type="button"
              className="coco-add-agent-key-toggle"
              aria-label={showKey ? '隐藏 API 令牌' : '显示 API 令牌'}
              onClick={() => setShowKey((prev) => !prev)}
            >
              {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </div>

        <div className="coco-add-agent-model-box">
          <div className="coco-add-agent-model-head">
            <span className="coco-v2-field-label">可用模型列表</span>
            <button
              type="button"
              className="coco-onboard-rescan-btn"
              disabled={probing}
              onClick={() => void handleProbeModels()}
            >
              <RefreshCw size={12} className={probing ? 'coco-v2-quota-spin' : undefined} />
              <span>{probing ? '检测中…' : '测试连接并检测模型'}</span>
            </button>
          </div>
          {probeBanner ? (
            <div className="coco-add-agent-status-bar" data-tone={probeBanner.tone} role="status">
              {probeBanner.text}
            </div>
          ) : null}
          <CocoAddAgentModelTags
            models={allModels}
            onRemove={(modelId) => {
              setProbedModels((prev) => prev.filter((m) => m !== modelId))
              setManualModels((prev) => prev.filter((m) => m !== modelId))
            }}
          />
          <div className="coco-add-agent-model-add">
            <input
              type="text"
              className="coco-v2-input"
              placeholder="手动补充模型 ID，例如 deepseek-chat（回车加入）"
              aria-label="手动补充模型 ID"
              value={manualModel}
              onChange={(e) => setManualModel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isImeOwnedKeyboardEvent(e)) {
                  e.preventDefault()
                  handleAddManualModels()
                }
              }}
            />
            <button type="button" className="coco-v2-btn-secondary" onClick={handleAddManualModels}>
              加入
            </button>
          </div>
        </div>

        {formError ? (
          <div className="coco-add-agent-status-bar" data-tone="error" role="alert">
            {formError}
          </div>
        ) : null}
      </div>

      <div className="coco-onboard-foot">
        <button
          type="button"
          className="coco-onboard-link-btn"
          onClick={() => {
            props.onClose()
            openCocoAgentSettings()
          }}
        >
          去设置管理全部密钥
        </button>
        <div className="coco-onboard-foot-right">
          <button type="button" className="coco-v2-btn-secondary" onClick={props.onClose}>
            取消
          </button>
          <button type="submit" className="coco-v2-btn-primary" disabled={saving}>
            {saving ? '保存中…' : '添加并开始对话'}
          </button>
        </div>
      </div>
    </form>
  )
}
