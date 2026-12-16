import React, { useEffect, useRef } from 'react'
import { MessageSquareText } from 'lucide-react'
import { CommentMarkdownAsync } from '@/components/comment-markdown/comment-markdown-lazy'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { CocoAgentIcon } from './CocoAgentIcons'
import { resolveCocoAgentById } from './coco-agent-catalog'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import type { CocoAgentEntry, CocoChatMessage } from './coco-codex-shell-store'
import type { CocoActiveApiStream } from './use-coco-api-direct-chat'

export function CocoChatMessagesList(props: {
  messages: readonly CocoChatMessage[]
  streamingMessage?: CocoActiveApiStream | null
  agentMap: ReadonlyMap<string, CocoAgentEntry>
  fallbackAgent: CocoAgentEntry | null
  canResumeVaultChat: boolean
  resumingVault: boolean
  onResumeVaultChat: () => void
  onSetupGeminiCli?: () => void
  onOpenGeminiWeb?: () => void
  onOpenTerminal?: () => void
  onToggleDiff?: () => void
}): React.JSX.Element {
  const {
    messages,
    streamingMessage = null,
    agentMap,
    fallbackAgent,
    canResumeVaultChat,
    resumingVault,
    onResumeVaultChat,
    onSetupGeminiCli,
    onOpenGeminiWeb
  } = props
  const { detectedIds } = useDetectedAgents({ kind: 'local' })
  const geminiInstalled = detectedIds?.includes('gemini') ?? false
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const stickToBottomRef = useRef(true)

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !stickToBottomRef.current) {
      return
    }
    el.scrollTop = el.scrollHeight
  }, [messages.length, streamingMessage?.text, streamingMessage?.reasoning])

  if (messages.length === 0 && !streamingMessage) {
    if (!fallbackAgent) {
      return <section className="coco-v2-welcome" aria-label="欢迎画布" />
    }
    return (
      <section className="coco-v2-welcome" aria-label="欢迎画布">
        <div className="coco-v2-welcome-mark">
          <CocoAgentIcon agent={fallbackAgent} size={44} staysBot botState="idle" />
        </div>
        <h1 className="coco-v2-welcome-heading">你想在 {fallbackAgent.name} 中构建什么？</h1>
        {fallbackAgent.id === 'gemini' && !geminiInstalled ? (
          <div className="coco-v2-welcome-actions">
            {onSetupGeminiCli ? (
              <button type="button" className="coco-v2-btn-primary" onClick={onSetupGeminiCli}>
                一键安装并登录 Gemini CLI
              </button>
            ) : null}
            {onOpenGeminiWeb ? (
              <button type="button" className="coco-v2-pill-btn" onClick={onOpenGeminiWeb}>
                打开 Gemini 网页端
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
    )
  }

  const streamAgent = streamingMessage
    ? resolveCocoAgentById(streamingMessage.agentId, agentMap, undefined, undefined, apiTokens)
    : null

  return (
    <div
      ref={scrollRef}
      className="coco-v2-messages-scroll"
      onScroll={(e) => {
        const el = e.currentTarget
        stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
      }}
    >
      <div className="coco-v2-messages-inner">
        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="coco-v2-msg-user">
                {msg.content}
              </div>
            )
          }
          const msgAgent = msg.agentId
            ? resolveCocoAgentById(msg.agentId, agentMap, undefined, undefined, apiTokens)
            : (fallbackAgent ?? resolveCocoAgentById('', agentMap, undefined, undefined, apiTokens))
          return (
            <div key={msg.id} className="coco-v2-msg-assistant">
              <div className="coco-v2-msg-head">
                <CocoAgentIcon agent={msgAgent} />
                <span>{msgAgent.name}</span>
                {msg.model ? <span className="coco-v2-msg-model-tag">{msg.model}</span> : null}
              </div>
              {msg.reasoning ? (
                <details className="coco-v2-reasoning-box">
                  <summary className="coco-v2-reasoning-summary">思考过程</summary>
                  <div className="coco-v2-reasoning-body">{msg.reasoning}</div>
                </details>
              ) : null}
              {msg.content ? (
                <div className="coco-v2-msg-body coco-v2-msg-markdown">
                  <CommentMarkdownAsync
                    content={msg.content}
                    singleTildeStrikethrough={false}
                    unknownHtmlAsText
                  />
                </div>
              ) : null}
              {msg.error ? (
                <div className="coco-v2-msg-error" role="alert">
                  {msg.error}
                </div>
              ) : null}
            </div>
          )
        })}

        {streamingMessage && streamAgent ? (
          <div className="coco-v2-msg-assistant" data-streaming="true">
            <div className="coco-v2-msg-head">
              <CocoAgentIcon agent={streamAgent} />
              <span>{streamAgent.name}</span>
              {streamingMessage.modelId ? (
                <span className="coco-v2-msg-model-tag">{streamingMessage.modelId}</span>
              ) : null}
              <span className="coco-v2-stream-badge">生成中</span>
            </div>
            {streamingMessage.reasoning ? (
              <details className="coco-v2-reasoning-box" open>
                <summary className="coco-v2-reasoning-summary">思考中…</summary>
                <div className="coco-v2-reasoning-body">{streamingMessage.reasoning}</div>
              </details>
            ) : null}
            {streamingMessage.text ? (
              <div className="coco-v2-msg-body coco-v2-msg-markdown">
                <CommentMarkdownAsync
                  content={streamingMessage.text}
                  growing
                  singleTildeStrikethrough={false}
                  unknownHtmlAsText
                />
              </div>
            ) : !streamingMessage.reasoning ? (
              <div className="coco-v2-msg-body coco-v2-stream-placeholder">
                正在连接模型并接收流式回复…
              </div>
            ) : null}
          </div>
        ) : null}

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
