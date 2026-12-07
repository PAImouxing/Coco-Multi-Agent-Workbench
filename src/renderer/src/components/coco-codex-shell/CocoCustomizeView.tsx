import React, { Suspense, useEffect, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'

const PluginsPage = lazy(() => import('@/components/plugins/PluginsPage'))
const SkillsPage = lazy(() => import('@/components/skills/SkillsPage'))

type CustomizeTab = 'plugins' | 'skills' | 'bots'

type RealPluginRow = {
  pluginKey: string
  name: string
  description: string
  enabled: boolean
}

type RealSkillRow = {
  key: string
  name: string
  description: string
  version: string
}

const FALLBACK_PLUGINS: RealPluginRow[] = [
  {
    pluginKey: 'builtin-worktree',
    name: 'Git Worktree 编排器',
    description: '一键分叉独立分支与并发隔离目录（内置能力）',
    enabled: true
  },
  {
    pluginKey: 'builtin-browser',
    name: '内置浏览器调试桥',
    description: '通过 Orca 原生 Webview 实时预览本地端口与网页端',
    enabled: true
  }
]

const FALLBACK_SKILLS: RealSkillRow[] = [
  {
    key: 'project-memory-loop',
    name: 'project-memory-loop',
    description: '防遗忘热交接卡与基线大纲闭环',
    version: '内置'
  },
  {
    key: 'impeccable',
    name: 'impeccable',
    description: '前端界面审计、视觉打磨与设计系统落地',
    version: '内置'
  }
]

const BOT_ITEMS = [
  {
    name: '代码审查伙伴（Orca Bot）',
    desc: '自动核对 Diff、设计系统门禁与潜在空指针，点击打开底层插件/伙伴配置。',
    tag: 'Orca Bot'
  },
  {
    name: '测试守护伙伴（Orca Bot）',
    desc: '针对变更文件运行定向 Vitest 与类型检查，点击管理自动化规则。',
    tag: 'Orca Bot'
  }
]

export function CocoCustomizeView(): React.JSX.Element {
  const [tab, setTab] = useState<CustomizeTab>('plugins')
  const [nativeView, setNativeView] = useState<'plugins' | 'skills' | null>(null)
  const [plugins, setPlugins] = useState<RealPluginRow[]>([])
  const [skills, setSkills] = useState<RealSkillRow[]>([])
  const [busyKey, setBusyKey] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void window.api.plugins
      .list()
      .then((list) => {
        if (cancelled || !Array.isArray(list)) {
          return
        }
        setPlugins(
          list.map((entry) => ({
            pluginKey: entry.pluginKey,
            name: entry.name || entry.pluginKey,
            description: entry.description || '已安装的本机插件',
            enabled: entry.status !== 'disabled'
          }))
        )
      })
      .catch(() => {
        // 无插件时降级展示内置能力
      })

    void window.api.skills
      .listManagedInstalls()
      .then((res) => {
        if (cancelled || res?.status !== 'ok' || !Array.isArray(res.value)) {
          return
        }
        setSkills(
          res.value.map((item) => ({
            key: `${item.packageId}-${item.scope}-${item.destinationIdentity}`,
            name: item.name || item.packageId,
            description: `作用域：${item.scope} · 状态：${item.state}`,
            version: item.versionId || '已安装'
          }))
        )
      })
      .catch(() => {
        // 静默降级
      })

    return () => {
      cancelled = true
    }
  }, [])

  const handleTogglePlugin = async (row: RealPluginRow): Promise<void> => {
    if (busyKey || row.pluginKey.startsWith('builtin-')) {
      return
    }
    setBusyKey(row.pluginKey)
    try {
      const next = await window.api.plugins.setEnabled({
        pluginKey: row.pluginKey,
        enabled: !row.enabled
      })
      if (Array.isArray(next)) {
        setPlugins(
          next.map((entry) => ({
            pluginKey: entry.pluginKey,
            name: entry.name || entry.pluginKey,
            description: entry.description || '已安装的本机插件',
            enabled: entry.status !== 'disabled'
          }))
        )
      }
    } finally {
      setBusyKey(null)
    }
  }

  if (nativeView) {
    return (
      <div className="coco-v2-embedded-surface">
        <div className="coco-v2-compliance-banner">
          <span>正在使用 Orca 原生{nativeView === 'plugins' ? '插件' : '技能'}管理视图</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => setNativeView(null)}
          >
            返回极简自定义中心
          </button>
        </div>
        <Suspense fallback={null}>
          {nativeView === 'plugins' ? <PluginsPage /> : <SkillsPage />}
        </Suspense>
      </div>
    )
  }

  const displayPlugins = plugins.length > 0 ? plugins : FALLBACK_PLUGINS
  const displaySkills = skills.length > 0 ? skills : FALLBACK_SKILLS

  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">自定义</h1>
            <p className="coco-v2-page-subtitle">
              直连本机插件（MCP / CLI）、已安装技能（Skills）与工作伙伴（Orca Bots）
            </p>
          </div>
          <div className="coco-v2-canvas-actions">
            <button
              type="button"
              className="coco-v2-btn-secondary"
              onClick={() => setNativeView('plugins')}
            >
              安装 / 管理插件
            </button>
            <button
              type="button"
              className="coco-v2-btn-secondary"
              onClick={() => setNativeView('skills')}
            >
              安装 / 管理技能
            </button>
          </div>
        </div>

        <div className="coco-v2-tab-strip" role="tablist">
          <button
            type="button"
            role="tab"
            className="coco-v2-tab-btn"
            data-active={tab === 'plugins' ? 'true' : 'false'}
            onClick={() => setTab('plugins')}
          >
            插件 ({displayPlugins.length})
          </button>
          <button
            type="button"
            role="tab"
            className="coco-v2-tab-btn"
            data-active={tab === 'skills' ? 'true' : 'false'}
            onClick={() => setTab('skills')}
          >
            技能 ({displaySkills.length})
          </button>
          <button
            type="button"
            role="tab"
            className="coco-v2-tab-btn"
            data-active={tab === 'bots' ? 'true' : 'false'}
            onClick={() => setTab('bots')}
          >
            工作伙伴 ({BOT_ITEMS.length})
          </button>
        </div>

        {tab === 'plugins' ? (
          <div className="coco-v2-grid-2">
            {displayPlugins.map((item) => (
              <div key={item.pluginKey} className="coco-v2-flat-card">
                <div>
                  <h3 className="coco-v2-card-title">{item.name}</h3>
                  <p className="coco-v2-card-desc">{item.description}</p>
                </div>
                <div className="coco-v2-card-foot">
                  <span>{item.pluginKey}</span>
                  <button
                    type="button"
                    className="coco-v2-switch-pill"
                    data-enabled={item.enabled ? 'true' : 'false'}
                    disabled={busyKey === item.pluginKey}
                    onClick={() => void handleTogglePlugin(item)}
                  >
                    {item.enabled ? '已启用' : '已停用'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {tab === 'skills' ? (
          <div className="coco-v2-grid-2">
            {displaySkills.map((item) => (
              <div key={item.key} className="coco-v2-flat-card">
                <div>
                  <h3 className="coco-v2-card-title">{item.name}</h3>
                  <p className="coco-v2-card-desc">{item.description}</p>
                </div>
                <div className="coco-v2-card-foot">
                  <span>版本：{item.version}</span>
                  <button
                    type="button"
                    className="coco-v2-btn-secondary"
                    onClick={() => setNativeView('skills')}
                  >
                    管理
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {tab === 'bots' ? (
          <div className="coco-v2-grid-2">
            {BOT_ITEMS.map((item) => (
              <div key={item.name} className="coco-v2-flat-card">
                <div>
                  <h3 className="coco-v2-card-title">{item.name}</h3>
                  <p className="coco-v2-card-desc">{item.desc}</p>
                </div>
                <div className="coco-v2-card-foot">
                  <span>{item.tag}</span>
                  <button
                    type="button"
                    className="coco-v2-btn-secondary"
                    onClick={() => setNativeView('plugins')}
                  >
                    去配置
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
