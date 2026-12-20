import { claudeConfigDirEnvPatch } from '../launch/claude-config-dir-pin'
import type { ClaudeStructuredLaunch } from '../launch/claude-structured-launch-resolution'
import { invalidateResolvedCliTarget } from '../../../agent-launch/preflight/agent-cli-version-cache'
import {
  recordStructuredAgentConnectDone,
  recordStructuredAgentFirstTextDelta,
  recordStructuredAgentTurnCompleted
} from '../../../runtime/agent-session/diagnostics/structured-agent-timing-diagnostics'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? Object(value) : null
}

function hasClaudeAssistantTextDelta(message: Record<string, unknown>): boolean {
  if (message.type === 'stream_event') {
    const event = asRecord(message.event)
    if (event?.type === 'content_block_delta') {
      const delta = asRecord(event.delta)
      return delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text.length > 0
    }
    return false
  }
  if (message.type === 'assistant') {
    const inner = asRecord(message.message)
    const content = inner?.content
    return (
      Array.isArray(content) &&
      content.some((block) => {
        const record = asRecord(block)
        return record?.type === 'text' && typeof record.text === 'string' && record.text.length > 0
      })
    )
  }
  return false
}

export function observeClaudeRootMessageTiming(
  sessionId: string,
  message: Record<string, unknown>,
  now: number
): void {
  if (hasClaudeAssistantTextDelta(message)) {
    recordStructuredAgentFirstTextDelta({ agent: 'claude', sessionId, now })
  } else if (message.type === 'result') {
    recordStructuredAgentTurnCompleted({
      agent: 'claude',
      sessionId,
      cancelled: message.is_error === true && message.subtype === 'cancelled',
      now
    })
  }
}

export function recordClaudeDirectConnectTiming(
  sessionId: string,
  connectStartedAt: number,
  now: number
): void {
  recordStructuredAgentConnectDone({
    agent: 'claude',
    sessionId,
    path: 'direct_spawn',
    connectMs: now - connectStartedAt,
    now
  })
}

export type ClaudeLaunchedTarget = {
  providerSessionId: string
  resumesTranscript: boolean
  pathToClaudeCodeExecutable?: string
  prefixArgs?: readonly string[]
  cwd?: string
  env?: Record<string, string>
}

export function invalidateClaudeLaunchedCliTarget(launched: ClaudeLaunchedTarget | null): void {
  if (!launched?.pathToClaudeCodeExecutable) {
    return
  }
  invalidateResolvedCliTarget({
    program: launched.pathToClaudeCodeExecutable,
    prefixArgs: launched.prefixArgs,
    cwd: launched.cwd,
    env: launched.env
  })
}

export function buildClaudeOpenChatLaunchSpec(launch: ClaudeStructuredLaunch) {
  return {
    pathToClaudeCodeExecutable: launch.pathToClaudeCodeExecutable,
    prefixArgs: launch.prefixArgs,
    options: launch.options,
    cwd: launch.cwd,
    env: {
      ...launch.env,
      ...claudeConfigDirEnvPatch(launch.claudeConfigDir, { env: launch.env })
    },
    ...(launch.envToDelete ? { envToDelete: launch.envToDelete } : {})
  }
}
