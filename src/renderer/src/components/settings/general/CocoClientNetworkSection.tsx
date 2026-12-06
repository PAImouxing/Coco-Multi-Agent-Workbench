import React, { useState } from 'react'
import { CheckCircle2, Globe, Loader2, ShieldCheck, XCircle } from 'lucide-react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  normalizeProxyBypassRules,
  normalizeProxyUrl,
  PROXY_URL_FAILURE_COPY,
  type ProxyUrlFailureCode
} from '../../../../../shared/network/network-proxy'
import type { ProxyConnectivityTestResult } from '../../../../../shared/network/proxy-connectivity-types'
import { cn } from '@/lib/class-names'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { Switch } from '../../ui/switch'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SearchableSetting } from '../section-layout/SearchableSetting'

type CocoClientNetworkSectionProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

function proxyErrorCopy(code: ProxyUrlFailureCode): string {
  switch (code) {
    case 'tooLong':
      return '代理地址过长，请检查输入。'
    case 'unsupportedProtocol':
      return '仅支持 http://、https:// 或 socks5:// 协议。'
    case 'missingHost':
      return '缺少代理主机名或端口，例如 http://127.0.0.1:7890。'
    case 'invalid':
    default:
      return PROXY_URL_FAILURE_COPY.invalid
  }
}

export function CocoClientNetworkSection({
  settings,
  updateSettings
}: CocoClientNetworkSectionProps): React.JSX.Element {
  const savedProxyUrl = settings.httpProxyUrl ?? ''
  const savedBypass = settings.httpProxyBypassRules ?? ''
  const injectChildEnv = settings.httpProxyInjectChildEnv === true

  const [proxyDraft, setProxyDraft] = useState(savedProxyUrl)
  const [proxyDraftSource, setProxyDraftSource] = useState(savedProxyUrl)
  const [bypassDraft, setBypassDraft] = useState(savedBypass)
  const [bypassDraftSource, setBypassDraftSource] = useState(savedBypass)
  const [urlError, setUrlError] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<ProxyConnectivityTestResult | null>(null)

  if (proxyDraftSource !== savedProxyUrl) {
    setProxyDraftSource(savedProxyUrl)
    setProxyDraft(savedProxyUrl)
    setUrlError(null)
  }
  if (bypassDraftSource !== savedBypass) {
    setBypassDraftSource(savedBypass)
    setBypassDraft(savedBypass)
  }

  const isLockedProxy = Boolean(savedProxyUrl.trim())
  const hasUnsavedChanges =
    proxyDraft.trim() !== savedProxyUrl || bypassDraft.trim() !== savedBypass

  const saveNetworkConfig = (): { ok: boolean; proxyUrl: string; bypassRules: string } => {
    const normalized = normalizeProxyUrl(proxyDraft)
    if (!normalized.ok) {
      setUrlError(proxyErrorCopy(normalized.code))
      return { ok: false, proxyUrl: savedProxyUrl, bypassRules: savedBypass }
    }
    const normalizedBypass = normalizeProxyBypassRules(bypassDraft)
    setUrlError(null)
    setProxyDraft(normalized.value)
    setBypassDraft(normalizedBypass)
    const updates: Partial<GlobalSettings> = {}
    if (normalized.value !== savedProxyUrl) {
      updates.httpProxyUrl = normalized.value
    }
    if (normalizedBypass !== savedBypass) {
      updates.httpProxyBypassRules = normalizedBypass
    }
    if (Object.keys(updates).length > 0) {
      updateSettings(updates)
    }
    return { ok: true, proxyUrl: normalized.value, bypassRules: normalizedBypass }
  }

  const handleDiscardDraft = (): void => {
    setProxyDraft(savedProxyUrl)
    setBypassDraft(savedBypass)
    setUrlError(null)
    setTestResult(null)
  }

  const handleClearProxy = (): void => {
    setProxyDraft('')
    setUrlError(null)
    setTestResult(null)
    if (savedProxyUrl) {
      updateSettings({ httpProxyUrl: '' })
    }
  }

  // Test uses current draft in an isolated probe session without mutating saved local settings.
  const handleTestConnectivity = async (): Promise<void> => {
    if (testing) {
      return
    }
    const normalized = normalizeProxyUrl(proxyDraft)
    if (!normalized.ok) {
      setUrlError(proxyErrorCopy(normalized.code))
      return
    }
    const normalizedBypass = normalizeProxyBypassRules(bypassDraft)
    setUrlError(null)
    setTesting(true)
    setTestResult(null)
    try {
      const result = await window.api.settings.testProxyConnection?.({
        httpProxyUrl: normalized.value,
        httpProxyBypassRules: normalizedBypass
      })
      setTestResult(
        result ?? {
          ok: false,
          mode: normalized.value ? 'configured' : 'system',
          egressIp: null,
          latencyMs: null,
          endpoint: null,
          error: '当前运行环境不支持代理连通性检测。'
        }
      )
    } catch (error) {
      setTestResult({
        ok: false,
        mode: normalized.value ? 'configured' : 'system',
        egressIp: null,
        latencyMs: null,
        endpoint: null,
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setTesting(false)
    }
  }

  return (
    <SettingsGroup title="Coco 客户端网络">
      <SearchableSetting
        title="Coco 客户端网络"
        description="锁定专属代理线路，确保客户端、内置浏览器与 AI 代理全程走同一固定出口 IP。"
        keywords={[
          'coco',
          '网络',
          '代理',
          '线路',
          '固定ip',
          '防封',
          'proxy',
          'http_proxy',
          'https_proxy',
          'socks5',
          'bypass',
          'network'
        ]}
        className="space-y-3.5 py-3.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">专属代理线路</span>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                  isLockedProxy
                    ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : 'border-border bg-muted/50 text-muted-foreground'
                )}
              >
                <ShieldCheck className="h-3 w-3" />
                {isLockedProxy ? '已锁定专属代理' : '跟随系统网络'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              默认仅作用于 Coco 客户端、自动更新与内置浏览器，不改写系统代理或本机终端/CLI
              配置；先检测连通性，点击「保存并应用」后才正式生效。
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="coco-client-proxy-url" className="text-xs text-foreground">
            代理服务器地址（支持 http://、https://、socks5:// 及账号密码，自动加密保存）
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="coco-client-proxy-url"
              type="text"
              value={proxyDraft}
              onChange={(event) => {
                setProxyDraft(event.target.value)
                if (urlError) {
                  setUrlError(null)
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  saveNetworkConfig()
                }
              }}
              placeholder="例如 http://127.0.0.1:7890 或 socks5://user:pass@ip:port（留空则跟随系统）"
              className="min-w-[240px] flex-1 font-mono text-xs"
            />
            {hasUnsavedChanges ? (
              <>
                <Button type="button" size="sm" onClick={() => saveNetworkConfig()}>
                  保存并应用
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={handleDiscardDraft}>
                  放弃
                </Button>
              </>
            ) : null}
            {isLockedProxy ? (
              <Button type="button" size="sm" variant="outline" onClick={handleClearProxy}>
                清除
              </Button>
            ) : null}
          </div>
          {urlError ? <p className="text-xs text-destructive">{urlError}</p> : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="coco-client-proxy-bypass" className="text-xs text-foreground">
            绕过代理列表（可选，逗号或分号分隔，本地地址默认自动直连）
          </Label>
          <Input
            id="coco-client-proxy-bypass"
            type="text"
            value={bypassDraft}
            onChange={(event) => setBypassDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                saveNetworkConfig()
              }
            }}
            placeholder="localhost, 127.0.0.1, *.local"
            className="font-mono text-xs"
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-md border border-border/70 bg-muted/25 px-3 py-2">
          <div className="min-w-0 space-y-0.5">
            <Label htmlFor="coco-client-proxy-inject-child" className="text-xs font-medium">
              同步注入内置终端与 AI CLI 代理环境
            </Label>
            <p className="text-[11px] text-muted-foreground">
              关闭时保持本机终端及 Antigravity / Claude / Codex 原有代理配置不被覆盖。
            </p>
          </div>
          <Switch
            id="coco-client-proxy-inject-child"
            checked={injectChildEnv}
            onCheckedChange={(checked) => updateSettings({ httpProxyInjectChildEnv: checked })}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={testing}
            onClick={() => void handleTestConnectivity()}
            className="gap-1.5"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Globe className="h-3.5 w-3.5" />
            )}
            <span>{testing ? '正在检测出口 IP…' : '检测连通性与出口 IP'}</span>
          </Button>

          {testResult ? (
            <div
              className={cn(
                'flex min-w-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs',
                testResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-destructive/35 bg-destructive/10 text-destructive'
              )}
            >
              {testResult.ok ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-mono">
                    {testResult.mode === 'configured' ? '专属代理连通' : '系统网络连通'} · 出口 IP{' '}
                    {testResult.egressIp} · {testResult.latencyMs}ms
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">检测失败：{testResult.error}</span>
                </>
              )}
            </div>
          ) : null}
        </div>
      </SearchableSetting>
    </SettingsGroup>
  )
}
