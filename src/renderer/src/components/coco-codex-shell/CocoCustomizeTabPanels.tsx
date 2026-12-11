import React from 'react'
import { Blocks, Sparkles } from 'lucide-react'
import type { CocoCustomizeTabId } from './coco-codex-shell-types'
import type { RealPluginRow, RealSkillRow } from './coco-customize-helper'

export type SkillSourceFilter = 'all' | 'discovered' | 'managed'

export function CocoCustomizeTabPanels(props: {
  activeTab: CocoCustomizeTabId
  loading: boolean
  searchKeyword: string
  busyKey: string | null
  skillFilter: SkillSourceFilter
  skillCounts: { all: number; discovered: number; managed: number }
  plugins: readonly RealPluginRow[]
  skills: readonly RealSkillRow[]
  onChangeSkillFilter: (filter: SkillSourceFilter) => void
  onTogglePlugin: (row: RealPluginRow) => void
  onOpenNativeSkills: () => void
}): React.JSX.Element {
  const {
    activeTab,
    loading,
    searchKeyword,
    busyKey,
    skillFilter,
    skillCounts,
    plugins,
    skills,
    onChangeSkillFilter,
    onTogglePlugin,
    onOpenNativeSkills
  } = props
  const hasSearch = searchKeyword.trim().length > 0

  if (loading) {
    return (
      <div className="coco-v2-empty-card">
        <p className="coco-v2-empty-desc">
          {activeTab === 'skills'
            ? '正在扫描本机代理目录与托管技能...'
            : '正在读取本机插件与主题扩展...'}
        </p>
      </div>
    )
  }

  if (activeTab === 'plugins') {
    if (plugins.length === 0) {
      return (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            {hasSearch
              ? '未找到匹配的插件或主题。'
              : '本机暂未安装宿主插件或主题扩展，可前往原生插件市场安装。'}
          </p>
        </div>
      )
    }

    return (
      <div className="coco-v2-raycast-list">
        {plugins.map((item) => (
          <div key={item.pluginKey} className="coco-v2-raycast-row">
            <div className="coco-v2-raycast-main">
              <span className="coco-v2-sem-icon" aria-hidden="true">
                <Blocks size={16} strokeWidth={1.75} />
              </span>
              <div className="coco-v2-raycast-text">
                <div className="coco-v2-raycast-title-line">
                  <span className="coco-v2-raycast-title">{item.name}</span>
                  <span className="coco-v2-tag" title={item.pluginKey}>
                    {item.pluginKey}
                  </span>
                </div>
                <div className="coco-v2-raycast-desc">{item.description}</div>
              </div>
            </div>
            <div className="coco-v2-raycast-actions">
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

  return (
    <div>
      <div className="coco-v2-filter-pills" role="tablist" aria-label="技能来源筛选">
        <button
          type="button"
          role="tab"
          aria-selected={skillFilter === 'all'}
          className="coco-v2-filter-pill"
          data-active={skillFilter === 'all' ? 'true' : 'false'}
          onClick={() => onChangeSkillFilter('all')}
        >
          <span>全部技能</span>
          <span className="coco-v2-filter-pill-count">{skillCounts.all}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={skillFilter === 'discovered'}
          className="coco-v2-filter-pill"
          data-active={skillFilter === 'discovered' ? 'true' : 'false'}
          onClick={() => onChangeSkillFilter('discovered')}
        >
          <span>本机发现</span>
          <span className="coco-v2-filter-pill-count">{skillCounts.discovered}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={skillFilter === 'managed'}
          className="coco-v2-filter-pill"
          data-active={skillFilter === 'managed' ? 'true' : 'false'}
          onClick={() => onChangeSkillFilter('managed')}
        >
          <span>托管安装</span>
          <span className="coco-v2-filter-pill-count">{skillCounts.managed}</span>
        </button>
      </div>

      {skills.length === 0 ? (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            {hasSearch
              ? '未找到匹配的技能。'
              : '暂未发现本机或托管技能，可前往原生技能管理安装或由多 Bot 协同群同步。'}
          </p>
        </div>
      ) : (
        <div className="coco-v2-raycast-list">
          {skills.map((item) => (
            <div key={item.key} className="coco-v2-raycast-row">
              <div className="coco-v2-raycast-main">
                <span className="coco-v2-sem-icon" aria-hidden="true">
                  <Sparkles size={16} strokeWidth={1.75} />
                </span>
                <div className="coco-v2-raycast-text">
                  <div className="coco-v2-raycast-title-line">
                    <span className="coco-v2-raycast-title">{item.name}</span>
                    <span className="coco-v2-tag">{item.scopeLabel}</span>
                    <span className="coco-v2-tag">{item.version}</span>
                  </div>
                  <div className="coco-v2-raycast-desc">{item.description}</div>
                </div>
              </div>
              <div className="coco-v2-raycast-actions">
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
      )}
    </div>
  )
}
