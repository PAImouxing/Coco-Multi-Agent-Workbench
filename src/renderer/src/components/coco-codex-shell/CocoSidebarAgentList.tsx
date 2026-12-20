import React, { useEffect, useMemo, useRef } from 'react'
import { Plus, X } from 'lucide-react'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { prewarmVisibleAgentCatalogs } from '@/components/team-preset/team-agent-model-catalog-store'
import { isStructuredChatCapableAgent } from './coco-agent-capability-routing'
import { prewarmCustomApiTokenModels } from './coco-api-direct-dispatch'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import { CocoAgentIcon } from './CocoAgentIcons'
import type { CocoAgentEntry } from './coco-codex-shell-store'
import { resolveTuiAgentForCocoEntry } from './coco-native-chat-launcher'

export function CocoSidebarAgentList(props: {
  allAgents: readonly CocoAgentEntry[]
  activeAgentId: string
  onOpenCustomAgent: () => void
  onOpenDetectModal: () => void
  onSelectAgent: (agentId: string) => void
  onRemoveAgent: (agentId: string) => void
}): React.JSX.Element {
  const {
    allAgents,
    activeAgentId,
    onOpenCustomAgent,
    onOpenDetectModal,
    onSelectAgent,
    onRemoveAgent
  } = props
  const { detectedIds } = useDetectedAgents({ kind: 'local' })
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  const listRef = useRef<HTMLDivElement | null>(null)
  const installedSet = useMemo(
    () => (detectedIds ? new Set<string>(detectedIds) : null),
    [detectedIds]
  )

  useEffect(() => {
    if (!installedSet) {
      return
    }
    const readyStructured: string[] = []
    for (const agent of allAgents) {
      if (agent.kind !== 'cli') {
        continue
      }
      const tuiId = resolveTuiAgentForCocoEntry(agent)
      if (tuiId && installedSet.has(tuiId) && isStructuredChatCapableAgent(tuiId)) {
        readyStructured.push(tuiId)
      }
    }
    if (readyStructured.length > 0) {
      void prewarmVisibleAgentCatalogs(readyStructured)
    }
  }, [allAgents, installedSet])

  useEffect(() => {
    if (apiTokens.length > 0) {
      void prewarmCustomApiTokenModels(apiTokens)
    }
  }, [apiTokens])

  useEffect(() => {
    const activeRow = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    activeRow?.scrollIntoView?.({ block: 'nearest' })
  }, [activeAgentId, allAgents.length])

  return (
    <>
      <div className="coco-v2-section-label">
        <span>代理</span>
        <span>{allAgents.length}</span>
      </div>

      {allAgents.length === 0 ? (
        <div className="coco-orca-agent-empty" role="status">
          <span>尚未添加代理，侧栏仅保留你选中的工具。</span>
          <button type="button" className="coco-orca-agent-empty-btn" onClick={onOpenDetectModal}>
            检测本机代理
          </button>
        </div>
      ) : (
        <div
          ref={listRef}
          className="coco-orca-agent-list-scroll"
          role="list"
          aria-label="代理列表"
        >
          {allAgents.map((agent) => {
            const isSelected = agent.id === activeAgentId
            const tuiId = agent.kind === 'cli' ? resolveTuiAgentForCocoEntry(agent) : null
            const cliHealthKnown = Boolean(installedSet && tuiId)
            const cliInstalled = cliHealthKnown && tuiId ? installedSet!.has(tuiId) : null
            const statusTitle =
              agent.kind === 'web'
                ? '网页端 · 人工访问'
                : agent.kind === 'api'
                  ? 'API 直连 · 加密令牌存储'
                  : agent.kind === 'desktop'
                    ? 'Gemini 桌面端 · 本地人工桥接'
                    : cliInstalled === true
                      ? '本机 CLI 已就绪'
                      : cliInstalled === false
                        ? '本机未检测到该 CLI'
                        : '本机 CLI'
            return (
              <div
                key={agent.id}
                className="coco-v2-list-item coco-orca-agent-row"
                data-active={isSelected ? 'true' : 'false'}
                role="listitem"
              >
                <button
                  type="button"
                  className="coco-orca-agent-select-btn"
                  title={statusTitle}
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => onSelectAgent(agent.id)}
                >
                  <span className="coco-v2-item-main">
                    <CocoAgentIcon agent={agent} size={15} />
                    <span className="coco-v2-item-title">{agent.name}</span>
                  </span>
                  <span className="coco-orca-agent-status">
                    {agent.kind === 'web' ? (
                      <span className="coco-v2-item-meta">网页端</span>
                    ) : agent.kind === 'api' ? (
                      <span className="coco-v2-item-meta">API</span>
                    ) : agent.kind === 'desktop' ? (
                      <span className="coco-v2-item-meta">桌面端</span>
                    ) : cliInstalled === false ? (
                      <span className="coco-v2-item-meta">未安装</span>
                    ) : cliInstalled === true ? (
                      <span
                        className="coco-v2-status-dot"
                        data-ready="true"
                        aria-label={statusTitle}
                      />
                    ) : !tuiId ? (
                      <span className="coco-v2-item-meta">自定义</span>
                    ) : (
                      <span className="coco-v2-item-meta">检测中</span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  className="coco-orca-agent-rm-btn"
                  title={
                    agent.kind === 'api'
                      ? '从侧栏移除（不删除加密 API 密钥）'
                      : agent.builtIn
                        ? '从侧栏移除（不卸载本机工具）'
                        : '删除自定义代理'
                  }
                  aria-label={`移除 ${agent.name}`}
                  onClick={() => onRemoveAgent(agent.id)}
                >
                  <X size={12} />
                </button>
              </div>
            )
          })}
        </div>
      )}

      <button type="button" className="coco-orca-add-agent-btn" onClick={onOpenCustomAgent}>
        <Plus size={13} strokeWidth={1.8} />
        <span>添加代理</span>
      </button>
    </>
  )
}
