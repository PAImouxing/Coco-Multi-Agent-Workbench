import React from 'react'
import { MessageSquareText } from 'lucide-react'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry, CocoChatMessage } from './coco-codex-shell-store'

export function CocoChatMessagesList(props: {
  messages: readonly CocoChatMessage[]
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry
  canResumeVaultChat: boolean
  resumingVault: boolean
  onResumeVaultChat: () => void
  onOpenTerminal?: () => void
  onToggleDiff?: () => void
}): React.JSX.Element {
  const {
    messages,
    agentMap,
    fallbackAgent,
    canResumeVaultChat,
    resumingVault,
    onResumeVaultChat
  } = props

  if (messages.length === 0) {
    return (
      <section className="coco-v2-welcome" aria-label="欢迎画布">
        <div className="coco-v2-welcome-mark">
          <CocoAgentIcon agent={fallbackAgent} size={44} staysBot botState="idle" />
        </div>
        <h1 className="coco-v2-welcome-heading">你想在 {fallbackAgent.name} 中构建什么？</h1>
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
          return (
            <div key={msg.id} className="coco-v2-msg-assistant">
              <div className="coco-v2-msg-head">
                <CocoAgentIcon agent={msgAgent} />
                <span>{msgAgent.name}</span>
                {msg.model ? <span className="coco-v2-msg-model-tag">{msg.model}</span> : null}
              </div>
              <div className="coco-v2-msg-body">{msg.content}</div>
            </div>
          )
        })}

        {canResumeVaultChat ? (
          <div className="coco-v2-msg-actions">
            <button
              type="button"
              className="coco-v2-btn-primary"
              disabled={resumingVault}
              onClick={onResumeVaultChat}
            >
              <MessageSquareText size={13} />
              <span>{resumingVault ? '正在恢复会话…' : '在原生对话中继续此会话'}</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
