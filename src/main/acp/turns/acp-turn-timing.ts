import type { PromptResponse } from '../generated/acp-protocol.generated'
import {
  markStructuredAgentPromptDispatched,
  recordStructuredAgentTurnCompleted
} from '../../runtime/agent-session/diagnostics/structured-agent-timing-diagnostics'
import type { AcpStructuredTurnsDeps } from './acp-turn-dispatch-contract'

export type AcpTurnTimingMeta = {
  agent: string
  sessionId: string
}

export type AcpStructuredTurnsTimedDeps = AcpStructuredTurnsDeps & {
  timing?: AcpTurnTimingMeta
}

/** Dispatches an ACP prompt while recording scalar-only dispatch and completion timing samples. */
export function dispatchTimedAcpPrompt(
  deps: AcpStructuredTurnsTimedDeps,
  prompt: Parameters<AcpStructuredTurnsDeps['connection']['prompt']>[0],
  promptId: string,
  earlier?: Promise<PromptResponse>
): { answered: Promise<PromptResponse>; markCompleted: (cancelled: boolean, at: number) => void } {
  const { timing, lane } = deps
  // Inject identity only for dialects that echo it on turn events.
  const meta = lane.translator.injectsPromptIdentity ? { promptId, requestId: promptId } : undefined
  if (timing) {
    markStructuredAgentPromptDispatched({ ...timing, now: deps.now() })
  }
  const answered = earlier ?? deps.connection.prompt(prompt, meta)
  return {
    answered,
    markCompleted: (cancelled, at) => {
      if (timing) {
        recordStructuredAgentTurnCompleted({ ...timing, cancelled, now: at })
      }
    }
  }
}
