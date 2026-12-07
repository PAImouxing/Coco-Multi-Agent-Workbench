import React from 'react'
import { Plus, X } from 'lucide-react'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry } from './coco-codex-shell-store'

export function CocoSidebarAgentList(props: {
  allAgents: readonly CocoAgentEntry[]
  activeAgentId: string
  onOpenCustomAgent: () => void
  onSelectAgent: (agentId: string) => void
  onRemoveCustomAgent: (agentId: string) => void
}): React.JSX.Element {
  const { allAgents, activeAgentId, onOpenCustomAgent, onSelectAgent, onRemoveCustomAgent } = props

  return (
    <>
      <button type="button" className="coco-v2-add-agent-btn" onClick={onOpenCustomAgent}>
        <Plus size={14} strokeWidth={1.8} />
        <span>自定义代理</span>
      </button>

      <div className="coco-v2-section-label">
        <span>代理</span>
        <span>{allAgents.length}</span>
      </div>

      {allAgents.map((agent) => {
        const isSelected = agent.id === activeAgentId
        return (
          <div
            key={agent.id}
            className="coco-v2-list-item"
            data-active={isSelected ? 'true' : 'false'}
            role="button"
            tabIndex={0}
            onClick={() => onSelectAgent(agent.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelectAgent(agent.id)
              }
            }}
          >
            <span className="coco-v2-item-main">
              <CocoAgentIcon agent={agent} />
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
            ) : isSelected ? (
              <span className="coco-v2-status-dot" aria-label="当前代理" />
            ) : (
              <span className="coco-v2-item-meta">
                {agent.kind === 'web' ? '网页端' : agent.kind === 'api' ? 'API' : 'CLI'}
              </span>
            )}
          </div>
        )
      })}
    </>
  )
}
