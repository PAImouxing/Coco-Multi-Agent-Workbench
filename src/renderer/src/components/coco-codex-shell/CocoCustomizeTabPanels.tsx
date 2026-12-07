import React from 'react'
import { Plus } from 'lucide-react'
import type { RealBotRow, RealPluginRow, RealSkillRow } from './coco-customize-helper'

export function CocoCustomizeTabPanels(props: {
  tab: 'plugins' | 'skills' | 'bots'
  loading: boolean
  botsEnabled: boolean
  searchKeyword: string
  busyKey: string | null
  plugins: readonly RealPluginRow[]
  skills: readonly RealSkillRow[]
  bots: readonly RealBotRow[]
  onTogglePlugin: (row: RealPluginRow) => void
  onOpenBot: (row: RealBotRow) => void
  onOpenNativePlugins: () => void
  onOpenNativeSkills: () => void
  onOpenNewBot: () => void
  onOpenSettings: () => void
}): React.JSX.Element | null {
  const {
    tab,
    loading,
    botsEnabled,
    searchKeyword,
    busyKey,
    plugins,
    skills,
    bots,
    onTogglePlugin,
    onOpenBot,
    onOpenNativePlugins,
    onOpenNativeSkills,
    onOpenNewBot,
    onOpenSettings
  } = props
  const hasSearch = searchKeyword.trim().length > 0

  if (tab === 'plugins') {
    if (loading) {
      return (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">正在读取本机插件列表...</p>
        </div>
      )
    }
    if (plugins.length === 0) {
      return (
        <div className="coco-v2-empty-card">
          <h2 className="coco-v2-empty-title">
            {hasSearch ? '未找到匹配的插件' : '本机暂未安装扩展插件'}
          </h2>
          <p className="coco-v2-empty-desc">
            {hasSearch
              ? '请更换筛选关键词，或前往原生插件市场安装新插件。'
              : '前往原生插件市场浏览并安装真实的 MCP 或工具扩展插件，安装后将自动展示在这里。'}
          </p>
          <div className="coco-v2-empty-actions">
            <button type="button" className="coco-v2-btn-primary" onClick={onOpenNativePlugins}>
              打开原生插件市场
            </button>
          </div>
        </div>
      )
    }
    return (
      <div className="coco-v2-grid-2">
        {plugins.map((item) => (
          <div key={item.pluginKey} className="coco-v2-flat-card">
            <div>
              <div className="coco-v2-title-row">
                <h3 className="coco-v2-card-title coco-v2-title-text">{item.name}</h3>
                <span className="coco-v2-tag" title={item.pluginKey}>
                  {item.pluginKey}
                </span>
              </div>
              <p className="coco-v2-card-desc">{item.description}</p>
            </div>
            <div className="coco-v2-card-foot">
              <span>{item.enabled ? '已启用' : '已停用'}</span>
              <button
                type="button"
                className="coco-v2-switch-pill"
                data-enabled={item.enabled ? 'true' : 'false'}
                disabled={busyKey === item.pluginKey}
                onClick={() => onTogglePlugin(item)}
              >
                {item.enabled ? '已启用' : '已停用'}
              </button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (tab === 'skills') {
    if (loading) {
      return (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">正在读取本机托管技能列表...</p>
        </div>
      )
    }
    if (skills.length === 0) {
      return (
        <div className="coco-v2-empty-card">
          <h2 className="coco-v2-empty-title">
            {hasSearch ? '未找到匹配的技能' : '暂未发现本机托管技能'}
          </h2>
          <p className="coco-v2-empty-desc">
            {hasSearch
              ? '请更换筛选关键词，或打开原生技能管理器查看全部技能。'
              : '安装后的全局技能或由多模型协同群同步的群规范技能将在此统一列出。'}
          </p>
          <div className="coco-v2-empty-actions">
            <button type="button" className="coco-v2-btn-primary" onClick={onOpenNativeSkills}>
              打开原生技能管理
            </button>
          </div>
        </div>
      )
    }
    return (
      <div className="coco-v2-grid-2">
        {skills.map((item) => (
          <div key={item.key} className="coco-v2-flat-card">
            <div>
              <div className="coco-v2-title-row">
                <h3 className="coco-v2-card-title coco-v2-title-text">{item.name}</h3>
                <span className="coco-v2-tag">{item.scopeLabel}</span>
                <span className="coco-v2-tag">{item.version}</span>
              </div>
              <p className="coco-v2-card-desc">{item.description}</p>
            </div>
            <div className="coco-v2-card-foot">
              <span className="coco-v2-tag coco-v2-tag-success">{item.stateLabel}</span>
              <button
                type="button"
                className="coco-v2-btn-secondary coco-v2-btn-compact"
                onClick={onOpenNativeSkills}
              >
                管理
              </button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (!botsEnabled) {
    return (
      <div className="coco-v2-empty-card">
        <h2 className="coco-v2-empty-title">当前未启用工作伙伴（Bots）</h2>
        <p className="coco-v2-empty-desc">
          工作伙伴功能已在宿主设置中关闭。前往设置启用 Bots
          后，即可在此直接创建并打开真实工作伙伴会话。
        </p>
        <div className="coco-v2-empty-actions">
          <button type="button" className="coco-v2-btn-primary" onClick={onOpenSettings}>
            前往设置开启
          </button>
        </div>
      </div>
    )
  }

  if (bots.length === 0) {
    return (
      <div className="coco-v2-empty-card">
        <h2 className="coco-v2-empty-title">
          {hasSearch ? '未找到匹配的工作伙伴' : '当前暂无本机工作伙伴'}
        </h2>
        <p className="coco-v2-empty-desc">
          {hasSearch
            ? '请更换筛选关键词，或点击下方新建一个工作伙伴。'
            : '创建专属角色的工作伙伴后，它们将在此真实列出，支持一键打开独立会话。'}
        </p>
        <div className="coco-v2-empty-actions">
          <button type="button" className="coco-v2-btn-primary" onClick={onOpenNewBot}>
            <Plus size={14} />
            <span>新建工作伙伴</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="coco-v2-grid-2">
      {bots.map((item) => (
        <div key={item.id} className="coco-v2-flat-card">
          <div>
            <div className="coco-v2-title-row">
              <span className="coco-v2-status-dot" data-state={item.paused ? 'idle' : 'active'} />
              <h3 className="coco-v2-card-title coco-v2-title-text">{item.name}</h3>
              <span className="coco-v2-tag" title={item.modelLabel}>
                {item.modelLabel}
              </span>
            </div>
            <p className="coco-v2-card-desc">
              工作目录：~/.orca/bots/{item.folder} · {item.paused ? '已暂停' : '就绪'}
            </p>
          </div>
          <div className="coco-v2-card-foot">
            <span>Orca Bot</span>
            <button
              type="button"
              className="coco-v2-btn-secondary coco-v2-btn-compact"
              disabled={busyKey === item.id}
              onClick={() => onOpenBot(item)}
            >
              {busyKey === item.id ? '打开中...' : '打开会话'}
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
