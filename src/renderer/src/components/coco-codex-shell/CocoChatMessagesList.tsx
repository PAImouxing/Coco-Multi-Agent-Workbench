import React, { useState } from 'react'
import { GitCompare, Sparkles, Terminal as TerminalIcon } from 'lucide-react'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry, CocoChatMessage } from './coco-codex-shell-store'

export function CocoChatMessagesList(props: {
  projectName: string
  messages: readonly CocoChatMessage[]
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  onOpenTerminal: () => void
  onToggleDiff: () => void
}): React.JSX.Element {
  const { projectName, messages, agentMap, fallbackAgent, onOpenTerminal, onToggleDiff } = props
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({})

  if (messages.length === 0) {
    return (
      <section className="coco-v2-welcome" aria-label="欢迎画布">
        <div className="coco-v2-welcome-mark">
          <Sparkles size={20} strokeWidth={1.75} />
        </div>
        <h1 className="coco-v2-welcome-heading">
          你想让我们在 <span className="coco-v2-welcome-project">{projectName}</span> 中构建什么？
        </h1>
      </section>
    )
  }

  return (
    <div className="coco-v2-messages-scroll">
      <div className="coco-v2-messages-inner">
        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="coco-v2-msg-user">
                {msg.content}
              </div>
            )
          }
          const msgAgent = agentMap.get(msg.agentId) ?? fallbackAgent
          const isOpen = Boolean(expandedSteps[msg.id])
          return (
            <div key={msg.id} className="coco-v2-msg-assistant">
              <div className="coco-v2-msg-head">
                <CocoAgentIcon agent={msgAgent} />
                <span>{msgAgent.name}</span>
                <span className="coco-v2-msg-model-tag">{msg.model}</span>
              </div>
              {msg.steps && msg.steps.length > 0 ? (
                <div className="coco-v2-steps-card">
                  <button
                    type="button"
                    className="coco-v2-steps-toggle"
                    onClick={() =>
                      setExpandedSteps((prev) => ({
                        ...prev,
                        [msg.id]: !prev[msg.id]
                      }))
                    }
                  >
                    <span>· 已执行 {msg.steps.length} 个步骤</span>
                    <span>{isOpen ? '收起' : '展开'}</span>
                  </button>
                  {isOpen ? (
                    <ul className="coco-v2-steps-list">
                      {msg.steps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              <div className="coco-v2-msg-body">{msg.content}</div>
              <div className="coco-v2-msg-actions">
                <button type="button" className="coco-v2-pill-btn" onClick={onOpenTerminal}>
                  <TerminalIcon size={12} />
                  <span>查看真 PTY 终端</span>
                </button>
                <button type="button" className="coco-v2-pill-btn" onClick={onToggleDiff}>
                  <GitCompare size={12} />
                  <span>查看 Diff</span>
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
