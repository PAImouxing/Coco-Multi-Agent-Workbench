import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { openBotHomeTab, useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { refreshBotHost } from '@/lib/bot-host-refresh'
import { NewBotDialog } from '@/components/bots/NewBotDialog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  filterByKeyword,
  mapRealBots,
  mapRealPlugins,
  mapRealSkills,
  type RealBotRow,
  type RealPluginRow,
  type RealSkillRow
} from './coco-customize-helper'
import { CocoCustomizeTabPanels } from './CocoCustomizeTabPanels'

const PluginsPage = lazy(() => import('@/components/plugins/PluginsPage'))
const SkillsPage = lazy(() => import('@/components/skills/SkillsPage'))

type CustomizeTab = 'plugins' | 'skills' | 'bots'

export function CocoCustomizeView(): React.JSX.Element {
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)

  const botsEnabled = useBotsEnabled()
  const rawBots = useBots(botsEnabled)

  const [tab, setTab] = useState<CustomizeTab>('plugins')
  const [nativeView, setNativeView] = useState<'plugins' | 'skills' | null>(null)
  const [newBotOpen, setNewBotOpen] = useState(false)
  const [searchKeyword, setSearchKeyword] = useState('')

  const [plugins, setPlugins] = useState<RealPluginRow[]>([])
  const [skills, setSkills] = useState<RealSkillRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const errors: string[] = []
    try {
      const [pluginsRes, skillsRes] = await Promise.allSettled([
        window.api.plugins.list(),
        window.api.skills.listManagedInstalls()
      ])

      if (pluginsRes.status === 'fulfilled') {
        setPlugins(mapRealPlugins(pluginsRes.value))
      } else {
        setPlugins([])
        errors.push('读取本机插件列表失败')
      }

      if (skillsRes.status === 'fulfilled' && skillsRes.value?.status === 'ok') {
        setSkills(mapRealSkills(skillsRes.value.value))
      } else {
        setSkills([])
        if (skillsRes.status === 'rejected') {
          errors.push('读取本机技能列表失败')
        }
      }

      if (botsEnabled) {
        await refreshBotHost(LOCAL_EXECUTION_HOST_ID).catch(() => {
          // 刷新本机工作伙伴失败时保持当前真实快照
        })
      }

      if (errors.length > 0) {
        setLoadError(errors.join('；'))
      }
    } finally {
      setLoading(false)
    }
  }, [botsEnabled])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const botRows = useMemo(() => mapRealBots(rawBots), [rawBots])

  const filteredPlugins = useMemo(
    () => filterByKeyword(plugins, searchKeyword),
    [plugins, searchKeyword]
  )
  const filteredSkills = useMemo(
    () => filterByKeyword(skills, searchKeyword),
    [skills, searchKeyword]
  )
  const filteredBots = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase()
    if (!kw) {
      return botRows
    }
    return botRows.filter(
      (row) =>
        row.name.toLowerCase().includes(kw) ||
        row.modelLabel.toLowerCase().includes(kw) ||
        row.folder.toLowerCase().includes(kw)
    )
  }, [botRows, searchKeyword])

  const handleTogglePlugin = async (row: RealPluginRow): Promise<void> => {
    if (busyKey) {
      return
    }
    setBusyKey(row.pluginKey)
    try {
      const next = await window.api.plugins.setEnabled({
        pluginKey: row.pluginKey,
        enabled: !row.enabled
      })
      setPlugins(mapRealPlugins(next))
      toast.success(row.enabled ? `已停用插件「${row.name}」` : `已启用插件「${row.name}」`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '切换插件状态失败')
    } finally {
      setBusyKey(null)
    }
  }

  const handleOpenBot = async (row: RealBotRow): Promise<void> => {
    if (busyKey) {
      return
    }
    setBusyKey(row.id)
    try {
      const opened = await openBotHomeTab(row.raw)
      if (!opened) {
        toast.error(`无法打开工作伙伴「${row.name}」的主页工作区`)
        return
      }
      setActiveSection('chat')
      setActiveDrawer('native-chat')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `打开工作伙伴「${row.name}」失败`)
    } finally {
      setBusyKey(null)
    }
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
              void loadAll()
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

  return (
    <div className="coco-v2-page-scroll">
      <div className="coco-v2-page-inner">
        <div className="coco-v2-page-header">
          <div>
            <h1 className="coco-v2-page-title">自定义</h1>
            <p className="coco-v2-page-subtitle">
              管理本机真实已安装的插件（MCP / CLI）、托管技能（Skills）与工作伙伴（Orca Bots）
            </p>
          </div>
          <div className="coco-v2-canvas-actions">
            <button
              type="button"
              className="coco-v2-btn-secondary"
              disabled={loading}
              onClick={() => void loadAll()}
            >
              <RefreshCw size={14} />
              <span>刷新</span>
            </button>
            {tab === 'plugins' ? (
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => setNativeView('plugins')}
              >
                打开原生插件市场
              </button>
            ) : null}
            {tab === 'skills' ? (
              <button
                type="button"
                className="coco-v2-btn-primary"
                onClick={() => setNativeView('skills')}
              >
                打开原生技能管理
              </button>
            ) : null}
            {tab === 'bots' ? (
              <button
                type="button"
                className="coco-v2-btn-primary"
                disabled={!botsEnabled}
                onClick={() => setNewBotOpen(true)}
              >
                <Plus size={14} />
                <span>新建工作伙伴</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="coco-v2-card-foot">
          <div className="coco-v2-tab-strip" role="tablist">
            <button
              type="button"
              role="tab"
              className="coco-v2-tab-btn"
              data-active={tab === 'plugins' ? 'true' : 'false'}
              onClick={() => setTab('plugins')}
            >
              插件 ({plugins.length})
            </button>
            <button
              type="button"
              role="tab"
              className="coco-v2-tab-btn"
              data-active={tab === 'skills' ? 'true' : 'false'}
              onClick={() => setTab('skills')}
            >
              技能 ({skills.length})
            </button>
            <button
              type="button"
              role="tab"
              className="coco-v2-tab-btn"
              data-active={tab === 'bots' ? 'true' : 'false'}
              onClick={() => setTab('bots')}
            >
              工作伙伴 ({botRows.length})
            </button>
          </div>

          <input
            className="coco-v2-input"
            value={searchKeyword}
            onChange={(event) => setSearchKeyword(event.target.value)}
            placeholder="筛选当前列表..."
            aria-label="筛选自定义列表"
          />
        </div>

        {loadError ? <div className="coco-v2-error-bar">{loadError}</div> : null}

        <CocoCustomizeTabPanels
          tab={tab}
          loading={loading}
          botsEnabled={botsEnabled}
          searchKeyword={searchKeyword}
          busyKey={busyKey}
          plugins={filteredPlugins}
          skills={filteredSkills}
          bots={filteredBots}
          onTogglePlugin={(row) => void handleTogglePlugin(row)}
          onOpenBot={(row) => void handleOpenBot(row)}
          onOpenNativePlugins={() => setNativeView('plugins')}
          onOpenNativeSkills={() => setNativeView('skills')}
          onOpenNewBot={() => setNewBotOpen(true)}
          onOpenSettings={() => setActiveSection('settings')}
        />
      </div>

      {newBotOpen ? (
        <NewBotDialog
          open={newBotOpen}
          onOpenChange={(open) => {
            setNewBotOpen(open)
            if (!open && botsEnabled) {
              void refreshBotHost(LOCAL_EXECUTION_HOST_ID).catch(() => {})
            }
          }}
          onCreated={(bot) => {
            toast.success(`已创建工作伙伴「${bot.name}」`)
          }}
        />
      ) : null}
    </div>
  )
}
