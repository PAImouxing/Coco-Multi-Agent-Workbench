import React from 'react'
import { BotMark } from './agent-bot-mark/BotMark'
import { agentArtwork } from './agent-bot-mark/agent-artwork'
import type { MarkState } from './agent-bot-mark/bots/clawd'
import {
  OPTICAL_TARGET_RATIO,
  getCachedNormalizedIconUrl,
  normalizeStaticIconUrl
} from './agent-bot-mark/bots/optical-metrics'
import { COCO_AGENT_ICON_URLS } from './coco-agent-icon-assets'
import {
  MONO_AGENT_ICON_KEYS,
  resolveAgentIconKey,
  resolveAgentIconKeyByText
} from './coco-agent-icon-resolver'
import { useCocoCodexShellStore, type CocoAgentEntry } from './coco-codex-shell-store'

export type CocoAgentBotState = MarkState

function useNormalizedStaticIconUrl(src: string | undefined): string | undefined {
  const cached = src ? getCachedNormalizedIconUrl(src) : undefined
  const [resolved, setResolved] = React.useState<{ src: string; url: string } | null>(null)

  React.useEffect(() => {
    if (!src || cached) {
      return
    }
    let cancelled = false
    void normalizeStaticIconUrl(src).then((url) => {
      if (!cancelled && url && url !== src) {
        setResolved({ src, url })
      }
    })
    return () => {
      cancelled = true
    }
  }, [src, cached])

  if (!src) {
    return undefined
  }
  if (cached) {
    return cached
  }
  if (resolved && resolved.src === src) {
    return resolved.url
  }
  return src
}

export function CocoAgentIconById(props: {
  agentId: string
  name?: string
  badgeText?: string
  size?: number
  botState?: CocoAgentBotState
  staysBot?: boolean
  animated?: boolean
}): React.JSX.Element {
  const {
    agentId,
    name,
    badgeText,
    size,
    botState = 'idle',
    staysBot = true,
    animated = true
  } = props
  const customAgent = useCocoCodexShellStore((s) =>
    agentId.startsWith('custom-') ? s.customAgents.find((item) => item.id === agentId) : undefined
  )
  const resolvedName = name ?? customAgent?.name ?? agentId
  const resolvedBadgeText = badgeText ?? customAgent?.badgeText
  const resolvedKey = customAgent
    ? resolveAgentIconKey(customAgent)
    : resolveAgentIconKeyByText(agentId, resolvedName)
  const lower = resolvedKey.toLowerCase()
  const dim = size ?? 15

  const artwork = agentArtwork(lower, true)
  const faviconUrl = artwork ? undefined : COCO_AGENT_ICON_URLS[lower]
  const normalizedFaviconUrl = useNormalizedStaticIconUrl(faviconUrl)
  const iconStyle: React.CSSProperties | undefined = size
    ? { width: size, height: size }
    : undefined

  if (artwork) {
    return (
      <span
        className="coco-v2-agent-icon coco-v2-agent-icon-botmark"
        data-agent={lower}
        data-bot-state={botState}
        style={iconStyle}
        aria-hidden="true"
      >
        <BotMark
          source={lower}
          size={dim}
          state={botState}
          light
          enabled={animated}
          staysBot={staysBot}
        />
      </span>
    )
  }

  if (faviconUrl) {
    const isMono = MONO_AGENT_ICON_KEYS.has(lower)
    return (
      <span
        className="coco-v2-agent-icon"
        data-agent={lower}
        data-bot-state={botState}
        style={iconStyle}
        aria-hidden="true"
      >
        <img
          src={normalizedFaviconUrl ?? faviconUrl}
          alt=""
          className={
            isMono ? 'coco-v2-agent-icon-img coco-v2-agent-icon-mono' : 'coco-v2-agent-icon-img'
          }
          style={{ width: dim, height: dim }}
        />
      </span>
    )
  }

  const badgeDim = Math.max(12, Math.round(dim * OPTICAL_TARGET_RATIO))
  const badgeStyle: React.CSSProperties = {
    width: badgeDim,
    height: badgeDim,
    fontSize: Math.max(8, Math.round(badgeDim * 0.56)),
    borderRadius: Math.max(3, Math.round(badgeDim * 0.28))
  }

  return (
    <span className="coco-v2-agent-icon" data-agent={lower} style={iconStyle} aria-hidden="true">
      <span className="coco-v2-agent-badge" style={badgeStyle}>
        {resolvedBadgeText || Array.from(resolvedName)[0]?.toUpperCase() || 'A'}
      </span>
    </span>
  )
}

export function CocoAgentIcon({
  agent,
  size,
  botState,
  staysBot,
  animated
}: {
  agent: CocoAgentEntry
  size?: number
  botState?: CocoAgentBotState
  staysBot?: boolean
  animated?: boolean
}): React.JSX.Element {
  return (
    <CocoAgentIconById
      agentId={resolveAgentIconKey(agent)}
      name={agent.name}
      badgeText={agent.badgeText}
      size={size}
      botState={botState}
      staysBot={staysBot}
      animated={animated}
    />
  )
}
