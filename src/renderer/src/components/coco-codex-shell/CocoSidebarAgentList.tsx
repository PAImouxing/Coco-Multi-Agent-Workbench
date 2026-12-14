import React, { useMemo } from 'react'
import { Plus, X } from 'lucide-react'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry } from './coco-codex-shell-store'
import { resolveTuiAgentForCocoEntry } from './coco-native-chat-launcher'

export function CocoSidebarAgentList(props: {
  allAgents: readonly CocoAgentEntry[]
  activeAgentId: string
  onOpenCustomAgent: () => void
  onSelectAgent: (agentId: string) => void
  onRemoveCustomAgent: (agentId: string) => void
}): React.JSX.Element {
  const { allAgents, activeAgentId, onOpenCustomAgent, onSelectAgent, onRemoveCustomAgent } = props
  const { detectedIds } = useDetectedAgents({ kind: 'local' })
  const installedSet = useMemo(
    () => (detectedIds ? new Set<string>(detectedIds) : null),
    [detectedIds]
  )

  return (
    <>
      <div className="coco-v2-section-label">
        <span>代理</span>
        <span>{allAgents.length}</span>
      </div>

      <div className="coco-orca-agent-list-scroll" role="list" aria-label="代理列表">
        {allAgents.map((agent) => {
          const isSelected = agent.id === activeAgentId
          const tuiId = agent.kind === 'cli' ? resolveTuiAgentForCocoEntry(agent) : null
          const cliHealthKnown = Boolean(installedSet && tuiId)
          const cliInstalled = cliHealthKnown && tuiId ? installedSet!.has(tuiId) : null
          const statusTitle =
            agent.kind === 'web'
              ? '网页端 · 人工访问'
              : cliInstalled === true
                ? '本机 CLI 已就绪'
                : cliInstalled === false
                  ? '本机未检测到该 CLI'
                  : '本机 CLI'
          return (
            <div
              key={agent.id}
              className="coco-v2-list-item"
              data-active={isSelected ? 'true' : 'false'}
              role="button"
              tabIndex={0}
              title={statusTitle}
              onClick={() => onSelectAgent(agent.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelectAgent(agent.id)
                }
              }}
            >
              <span className="coco-v2-item-main">
                <CocoAgentIcon agent={agent} size={15} />
                <span className="coco-v2-item-title">{agent.name}</span>
              </span>
              {!agent.builtIn ? (
                <button
                  type="button"
                  className="coco-v2-icon-btn"
                  title="删除自定义代理"
                  aria-label={`删除 ${agent.name}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemoveCustomAgent(agent.id)
                  }}
                >
                  <X size={12} />
                </button>
              ) : agent.kind === 'web' ? (
                <span className="coco-v2-item-meta">网页端</span>
              ) : cliInstalled === false ? (
                <span className="coco-v2-item-meta">未安装</span>
              ) : cliInstalled === true ? (
                <span className="coco-v2-status-dot" data-ready="true" aria-label={statusTitle} />
              ) : !tuiId ? (
                <span className="coco-v2-item-meta">官方 CLI</span>
              ) : (
                <span className="coco-v2-item-meta">检测中</span>
              )}
            </div>
          )
        })}
      </div>

      <button type="button" className="coco-orca-add-agent-btn" onClick={onOpenCustomAgent}>
        <Plus size={13} strokeWidth={1.8} />
        <span>自定义代理</span>
      </button>
    </>
  )
}
