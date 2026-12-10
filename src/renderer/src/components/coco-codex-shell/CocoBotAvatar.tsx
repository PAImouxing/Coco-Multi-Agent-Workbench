import React from 'react'
import type { TeamBotAvatar } from '../../../../shared/orchestration/multi-model-team-groups'
import { AGENT_FAVICON_ASSETS } from '@/components/agent/icons/agent-favicon-assets'
import { PIXEL_BOT_PRESETS, type PixelBotPreset } from './bot-role-presets'
import { CocoAgentIconById } from './CocoAgentIcons'

export type AiAvatarCatalogItem = {
  id: string
  label: string
  faviconUrl?: string
}

const BUILTIN_VECTOR_AI_AVATARS: readonly AiAvatarCatalogItem[] = [
  { id: 'claude', label: 'Claude' },
  { id: 'codex', label: 'Codex / OpenAI' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'gemini', label: 'Gemini' }
]

const REPO_FAVICON_AI_AVATARS: readonly AiAvatarCatalogItem[] = Object.entries(AGENT_FAVICON_ASSETS)
  .filter(([id, url]) => Boolean(url) && id !== 'antigravity')
  .map(([id, url]) => ({
    id,
    label: id
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' '),
    faviconUrl: url
  }))

export const COCO_AI_AVATAR_CATALOG: readonly AiAvatarCatalogItem[] = [
  ...BUILTIN_VECTOR_AI_AVATARS,
  ...REPO_FAVICON_AI_AVATARS
]

const PIXEL_OUTLINE = '#18181b'
const PIXEL_EYE_GLINT = '#ffffff'

export function PixelBotSvg(props: { preset: PixelBotPreset; size?: number }): React.JSX.Element {
  const { preset: p, size = 16 } = props
  return (
    <svg
      className="coco-v2-pixel-bot-svg"
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {p.shape === 'cat' ? (
        <>
          <rect x="2" y="1" width="2" height="2" fill={PIXEL_OUTLINE} />
          <rect x="3" y="2" width="1" height="1" fill={p.body} />
          <rect x="8" y="1" width="2" height="2" fill={PIXEL_OUTLINE} />
          <rect x="8" y="2" width="1" height="1" fill={p.body} />
        </>
      ) : null}
      {p.shape === 'bunny' ? (
        <>
          <rect x="3" y="0" width="2" height="3" fill={PIXEL_OUTLINE} />
          <rect x="3" y="1" width="1" height="2" fill={p.hi} />
          <rect x="7" y="0" width="2" height="3" fill={PIXEL_OUTLINE} />
          <rect x="8" y="1" width="1" height="2" fill={p.hi} />
        </>
      ) : null}
      {p.shape === 'horn' ? (
        <>
          <rect x="2" y="1" width="1" height="2" fill={p.accent} />
          <rect x="9" y="1" width="1" height="2" fill={p.accent} />
        </>
      ) : null}
      {p.shape === 'sprout' ? (
        <>
          <rect x="5" y="1" width="2" height="2" fill={p.accent} />
          <rect x="4" y="0" width="2" height="1" fill={p.accent} />
        </>
      ) : null}
      {p.shape === 'antenna' ? (
        <>
          <rect x="5" y="0" width="2" height="1" fill={p.accent} />
          <rect x="5" y="1" width="1" height="2" fill={PIXEL_OUTLINE} />
        </>
      ) : null}
      {p.shape === 'crown' ? (
        <>
          <rect x="3" y="1" width="6" height="2" fill={p.accent} />
          <rect x="4" y="0" width="1" height="1" fill={p.hi} />
          <rect x="7" y="0" width="1" height="1" fill={p.hi} />
        </>
      ) : null}
      {p.shape === 'bear' ? (
        <>
          <rect x="2" y="2" width="2" height="2" fill={p.accent} />
          <rect x="8" y="2" width="2" height="2" fill={p.accent} />
        </>
      ) : null}
      {p.shape === 'headphones' ? (
        <>
          <rect x="1" y="4" width="1" height="4" fill={p.accent} />
          <rect x="10" y="4" width="1" height="4" fill={p.accent} />
          <rect x="3" y="2" width="6" height="1" fill={p.accent} />
        </>
      ) : null}
      <rect x="2" y="3" width="8" height="7" fill={PIXEL_OUTLINE} />
      <rect x="3" y="3" width="6" height="1" fill={p.hi} />
      <rect x="3" y="4" width="6" height="5" fill={p.body} />
      <rect x="2" y="4" width="1" height="4" fill={p.body} />
      <rect x="9" y="4" width="1" height="4" fill={p.body} />
      {p.eye === 'dot' ? (
        <>
          <rect x="4" y="5" width="1" height="2" fill={PIXEL_OUTLINE} />
          <rect x="7" y="5" width="1" height="2" fill={PIXEL_OUTLINE} />
        </>
      ) : null}
      {p.eye === 'bar' ? (
        <>
          <rect x="3" y="5" width="6" height="2" fill={PIXEL_OUTLINE} />
          <rect x="4" y="5" width="1" height="1" fill={p.hi} />
          <rect x="7" y="5" width="1" height="1" fill={p.hi} />
        </>
      ) : null}
      {p.eye === 'wide' ? (
        <>
          <rect x="3" y="5" width="2" height="2" fill={PIXEL_OUTLINE} />
          <rect x="7" y="5" width="2" height="2" fill={PIXEL_OUTLINE} />
          <rect x="3" y="5" width="1" height="1" fill={PIXEL_EYE_GLINT} />
          <rect x="7" y="5" width="1" height="1" fill={PIXEL_EYE_GLINT} />
        </>
      ) : null}
      {p.eye === 'happy' ? (
        <>
          <rect x="4" y="5" width="1" height="1" fill={PIXEL_OUTLINE} />
          <rect x="7" y="5" width="1" height="1" fill={PIXEL_OUTLINE} />
          <rect x="5" y="7" width="2" height="1" fill={p.accent} />
        </>
      ) : null}
      {p.shape === 'ghost' ? (
        <>
          <rect x="3" y="10" width="1" height="1" fill={p.body} />
          <rect x="5" y="10" width="2" height="1" fill={p.body} />
          <rect x="8" y="10" width="1" height="1" fill={p.body} />
        </>
      ) : (
        <>
          <rect x="3" y="10" width="2" height="1" fill={PIXEL_OUTLINE} />
          <rect x="7" y="10" width="2" height="1" fill={PIXEL_OUTLINE} />
        </>
      )}
    </svg>
  )
}

export function CocoBotAvatar(props: {
  avatar?: TeamBotAvatar
  agentId?: string
  name?: string
  size?: number
}): React.JSX.Element {
  const { avatar, agentId = 'codex', name, size = 16 } = props

  if (avatar?.kind === 'pixel') {
    const preset =
      PIXEL_BOT_PRESETS.find((item) => item.id === avatar.value) ?? PIXEL_BOT_PRESETS[0]
    return (
      <span className="coco-v2-bot-avatar" style={{ width: size, height: size }}>
        <PixelBotSvg preset={preset} size={size} />
      </span>
    )
  }

  if (avatar?.kind === 'upload' && avatar.value) {
    return (
      <span className="coco-v2-bot-avatar" style={{ width: size, height: size }}>
        <img
          src={avatar.value}
          alt=""
          className="coco-v2-bot-avatar-upload"
          style={{ width: size, height: size }}
        />
      </span>
    )
  }

  if (avatar?.kind === 'ai' && avatar.value) {
    return <CocoAgentIconById agentId={avatar.value} name={name || avatar.value} size={size} />
  }

  return <CocoAgentIconById agentId={agentId} name={name || agentId} size={size} />
}
