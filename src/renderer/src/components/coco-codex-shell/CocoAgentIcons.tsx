import React from 'react'
import type { CocoAgentEntry } from './coco-codex-shell-store'

export function CocoAgentIcon({ agent }: { agent: CocoAgentEntry }): React.JSX.Element {
  if (agent.iconKind === 'claude') {
    return (
      <span className="coco-v2-agent-icon coco-v2-agent-icon-claude" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <path
            d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
    )
  }

  if (agent.iconKind === 'codex') {
    return (
      <span className="coco-v2-agent-icon coco-v2-agent-icon-codex" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M5.6 6.2c.8-.9 2.2-1.1 3.3-.4 1 .6 1.5 1.8 1.2 3-.3 1.1-1.3 1.9-2.5 1.9"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <circle cx="8" cy="8" r="1.2" fill="currentColor" />
        </svg>
      </span>
    )
  }

  if (agent.iconKind === 'antigravity') {
    return (
      <span className="coco-v2-agent-icon coco-v2-agent-icon-antigravity" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <path
            d="M8 1.8 9.9 6.1 14.2 8 9.9 9.9 8 14.2 6.1 9.9 1.8 8 6.1 6.1 8 1.8Z"
            fill="currentColor"
          />
        </svg>
      </span>
    )
  }

  if (agent.iconKind === 'gemini') {
    return (
      <span className="coco-v2-agent-icon coco-v2-agent-icon-gemini" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
          <path
            d="M8 2c.7 3 2.9 5.3 6 6-3.1.7-5.3 2.9-6 6-.7-3.1-2.9-5.3-6-6 3.1-.7 5.3-3 6-6Z"
            fill="currentColor"
          />
        </svg>
      </span>
    )
  }

  return (
    <span className="coco-v2-agent-badge" aria-hidden="true">
      {agent.badgeText || Array.from(agent.name)[0]?.toUpperCase() || 'A'}
    </span>
  )
}
