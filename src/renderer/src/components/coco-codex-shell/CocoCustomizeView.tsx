import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { runWithFinally } from './coco-async-finally'
import {
  filterByKeyword,
  mapDiscoveredSkills,
  mapRealPlugins,
  mapRealSkills,
  mergeRealSkills,
  type RealPluginRow,
  type RealSkillRow
} from './coco-customize-helper'
import { CocoCustomizeTabPanels, type SkillSourceFilter } from './CocoCustomizeTabPanels'

const PluginsPage = lazy(() => import('@/components/plugins/PluginsPage'))
const SkillsPage = lazy(() => import('@/components/skills/SkillsPage'))

export function CocoCustomizeView(): React.JSX.Element {
  const activeCustomizeTab = useCocoCodexShellStore((s) => s.activeCustomizeTab)

  const [nativeView, setNativeView] = useState<'plugins' | 'skills' | null>(null)
  const [searchKeyword, setSearchKeyword] = useState('')
  const [skillFilter, setSkillFilter] = useState<SkillSourceFilter>('all')

  const [plugins, setPlugins] = useState<RealPluginRow[]>([])
  const [skills, setSkills] = useState<RealSkillRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const loadAll = useCallback(async (refreshSkills = false) => {
    setLoading(true)
    setLoadError(null)
    const errors: string[] = []
    await runWithFinally(
      async () => {
        const [pluginsRes, discoveredRes, managedRes] = await Promise.allSettled([
          window.api.plugins.list(),
          window.api.skills.discover(refreshSkills ? { refresh: true } : undefined),
          window.api.skills.listManagedInstalls()
        ])

        if (pluginsRes.status === 'fulfilled') {
          setPlugins(mapRealPlugins(pluginsRes.value))
        } else {
          setPlugins([])
          errors.push('读取本机插件列表失败')
        }

        const discovered =
          discoveredRes.status === 'fulfilled' ? mapDiscoveredSkills(discoveredRes.value) : []
        const managed =
          managedRes.status === 'fulfilled' && managedRes.value?.status === 'ok'
            ? mapRealSkills(managedRes.value.value)
            : []
        setSkills(mergeRealSkills(discovered, managed))
        if (discoveredRes.status === 'rejected' && managedRes.status === 'rejected') {
          errors.push('读取本机技能列表失败')
        }

        if (errors.length > 0) {
          setLoadError(errors.join('；'))
        }
      },
      () => setLoading(false)
    )
  }, [])

  useEffect(() => {
    void loadAll(false)
  }, [loadAll])

  // 切换分类时清空筛选词，避免误把上一页关键词带到下一页造成假空
  useEffect(() => {
    setSearchKeyword('')
  }, [activeCustomizeTab])

  const filteredPlugins = useMemo(
    () => filterByKeyword(plugins, searchKeyword),
    [plugins, searchKeyword]
  )

  const skillCounts = useMemo(
    () => ({
      all: skills.length,
      discovered: skills.filter((item) => item.sourceKind === 'discovered').length,
      managed: skills.filter((item) => item.sourceKind === 'managed').length
    }),
    [skills]
  )

  const filteredSkills = useMemo(() => {
    const bySource =
      skillFilter === 'all' ? skills : skills.filter((item) => item.sourceKind === skillFilter)
    return filterByKeyword(bySource, searchKeyword)
  }, [skills, skillFilter, searchKeyword])

  const handleTogglePlugin = async (row: RealPluginRow): Promise<void> => {
    if (busyKey) {
      return
    }
    setBusyKey(row.pluginKey)
    await runWithFinally(
      async () => {
        try {
          const next = await window.api.plugins.setEnabled({
            pluginKey: row.pluginKey,
            enabled: !row.enabled
          })
          setPlugins(mapRealPlugins(next))
          toast.success(row.enabled ? `已停用插件「${row.name}」` : `已启用插件「${row.name}」`)
        } catch (error) {
          toast.error(error instanceof Error ? error.message : '切换插件状态失败')
        }
      },
      () => setBusyKey(null)
    )
  }

  if (nativeView) {
    return (
      <div className="coco-v2-embedded-surface">
        <div className="coco-v2-compliance-banner">
          <span>正在使用宿主原生{nativeView === 'plugins' ? '插件' : '技能'}管理视图</span>
          <button
            type="button"
            className="coco-v2-btn-secondary"
            onClick={() => {
              setNativeView(null)
              void loadAll(true)
            }}
          >
            返回自定义中心
          </button>
        </div>
        <Suspense fallback={null}>
          {nativeView === 'plugins' ? <PluginsPage /> : <SkillsPage />}
        </Suspense>
      </div>
    )
  }

  const isSkills = activeCustomizeTab === 'skills'
  const pageTitle = isSkills ? '技能（Skills）' : '插件与主题'
  const pageSubtitle = isSkills
    ? '聚合本机代理目录与宿主托管技能，同步支持主输入框 / 补全。'
    : '管理本机已安装的宿主插件与主题扩展，启停实时生效。'
  const nativeActionLabel = isSkills ? '打开原生技能管理' : '打开原生插件市场'
  const searchPlaceholder = isSkills ? '筛选技能名称、来源或说明...' : '筛选插件名称或标识符...'

  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">{pageTitle}</h1>
            <p className="coco-v2-page-subtitle">{pageSubtitle}</p>
          </div>
          <div className="coco-v2-canvas-actions">
            <button
              type="button"
              className="coco-v2-btn-secondary"
              disabled={loading}
              onClick={() => void loadAll(true)}
            >
              <RefreshCw size={14} />
              <span>刷新</span>
            </button>
            <button
              type="button"
              className="coco-v2-btn-primary"
              onClick={() => setNativeView(isSkills ? 'skills' : 'plugins')}
            >
              {nativeActionLabel}
            </button>
          </div>
        </div>

        <input
          className="coco-v2-input"
          value={searchKeyword}
          onChange={(event) => setSearchKeyword(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label={isSkills ? '筛选技能列表' : '筛选插件与主题列表'}
        />

        {loadError ? <div className="coco-v2-error-bar">{loadError}</div> : null}

        <CocoCustomizeTabPanels
          activeTab={activeCustomizeTab}
          loading={loading}
          searchKeyword={searchKeyword}
          busyKey={busyKey}
          skillFilter={skillFilter}
          skillCounts={skillCounts}
          plugins={filteredPlugins}
          skills={filteredSkills}
          onChangeSkillFilter={setSkillFilter}
          onTogglePlugin={(row) => void handleTogglePlugin(row)}
          onOpenNativeSkills={() => setNativeView('skills')}
        />
      </div>
    </div>
  )
}
