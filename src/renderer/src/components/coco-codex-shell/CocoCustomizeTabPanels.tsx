import React from 'react'
import { Bot, Blocks, Sparkles } from 'lucide-react'
import type { RealBotRow, RealPluginRow, RealSkillRow } from './coco-customize-helper'

export function CocoCustomizeTabPanels(props: {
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
}): React.JSX.Element {
  const {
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

  if (loading) {
    return (
      <div className="coco-v2-empty-card">
        <p className="coco-v2-empty-desc">正在读取本机插件、技能与工作伙伴...</p>
      </div>
    )
  }

  return (
    <div>
      {/* 分区 1：插件 */}
      <div className="coco-v2-customize-section-head">
        <span className="coco-v2-customize-section-title">
          插件 · MCP / CLI（{plugins.length}）
        </span>
        <button
          type="button"
          className="coco-v2-btn-secondary coco-v2-btn-compact"
          onClick={onOpenNativePlugins}
        >
          打开原生插件市场
        </button>
      </div>
      {plugins.length === 0 ? (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            {hasSearch ? '未找到匹配的插件。' : '本机暂未安装扩展插件，可前往原生插件市场安装。'}
          </p>
        </div>
      ) : (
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
      )}

      {/* 分区 2：托管技能 */}
      <div className="coco-v2-customize-section-head">
        <span className="coco-v2-customize-section-title">
          托管技能 · Skills（{skills.length}）
        </span>
        <button
          type="button"
          className="coco-v2-btn-secondary coco-v2-btn-compact"
          onClick={onOpenNativeSkills}
        >
          打开原生技能管理
        </button>
      </div>
      {skills.length === 0 ? (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            {hasSearch
              ? '未找到匹配的技能。'
              : '暂未发现本机托管技能，或可由多模型协同群自动同步。'}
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

      {/* 分区 3：工作伙伴 */}
      <div className="coco-v2-customize-section-head">
        <span className="coco-v2-customize-section-title">工作伙伴 · Bots（{bots.length}）</span>
        {botsEnabled ? (
          <button
            type="button"
            className="coco-v2-btn-secondary coco-v2-btn-compact"
            onClick={onOpenNewBot}
          >
            新建工作伙伴
          </button>
        ) : (
          <button
            type="button"
            className="coco-v2-btn-secondary coco-v2-btn-compact"
            onClick={onOpenSettings}
          >
            前往设置启用
          </button>
        )}
      </div>
      {!botsEnabled ? (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            工作伙伴功能已在宿主设置中关闭，前往设置启用 Bots 后即可在此统一管理与直达会话。
          </p>
        </div>
      ) : bots.length === 0 ? (
        <div className="coco-v2-empty-card">
          <p className="coco-v2-empty-desc">
            {hasSearch ? '未找到匹配的工作伙伴。' : '当前暂无工作伙伴，点击右上按钮新建。'}
          </p>
        </div>
      ) : (
        <div className="coco-v2-raycast-list">
          {bots.map((item) => (
            <div key={item.id} className="coco-v2-raycast-row">
              <div className="coco-v2-raycast-main">
                <span className="coco-v2-sem-icon" aria-hidden="true">
                  <Bot size={16} strokeWidth={1.75} />
                </span>
                <div className="coco-v2-raycast-text">
                  <div className="coco-v2-raycast-title-line">
                    <span className="coco-v2-raycast-title">{item.name}</span>
                    <span className="coco-v2-tag">{item.modelLabel}</span>
                  </div>
                  <div className="coco-v2-raycast-desc">{item.folder}</div>
                </div>
              </div>
              <div className="coco-v2-raycast-actions">
                <button
                  type="button"
                  className="coco-v2-btn-secondary coco-v2-btn-compact"
                  disabled={busyKey === item.id}
                  onClick={() => onOpenBot(item)}
                >
                  打开主页
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
