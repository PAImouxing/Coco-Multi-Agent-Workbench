import React from 'react'
import { BotMark } from './agent-bot-mark/BotMark'
import { agentArtwork, agentArtworkKey } from './agent-bot-mark/agent-artwork'
import type { MarkState } from './agent-bot-mark/bots/clawd'
import { COCO_AGENT_ICON_URLS } from './coco-agent-icon-assets'
import {
  MONO_AGENT_ICON_KEYS,
  resolveAgentIconKey,
  resolveAgentIconKeyByText
} from './coco-agent-icon-resolver'
import { useCocoCodexShellStore, type CocoAgentEntry } from './coco-codex-shell-store'

export type CocoAgentBotState = MarkState

export const AGENT_ICON_OPTICAL_SCALE: Readonly<Record<string, number>> = {
  gemini: 1.16,
  antigravity: 1.04,
  openai: 1,
  claude: 0.96
}

export function getAgentIconOpticalScale(iconKey: string): number {
  const normalized = agentArtworkKey(iconKey)
  return AGENT_ICON_OPTICAL_SCALE[normalized] ?? 1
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
  const opticalScale = getAgentIconOpticalScale(artwork ? artwork.key : lower)
  const iconStyle: React.CSSProperties & { '--coco-icon-optical-scale': string } = {
    ...(size ? { width: size, height: size } : {}),
    '--coco-icon-optical-scale': String(opticalScale)
  }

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

  const faviconUrl = COCO_AGENT_ICON_URLS[lower]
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
          src={faviconUrl}
          alt=""
          className={
            isMono ? 'coco-v2-agent-icon-img coco-v2-agent-icon-mono' : 'coco-v2-agent-icon-img'
          }
          style={{ width: dim, height: dim }}
        />
      </span>
    )
  }

  const badgeStyle = size
    ? {
        width: size,
        height: size,
        fontSize: Math.max(9, Math.round(size * 0.5)),
        borderRadius: Math.max(4, Math.round(size * 0.25))
      }
    : undefined

  return (
    <span className="coco-v2-agent-badge" style={badgeStyle} aria-hidden="true">
      {resolvedBadgeText || Array.from(resolvedName)[0]?.toUpperCase() || 'A'}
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
