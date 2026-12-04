import { useCallback, useEffect, useRef } from 'react'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  pendingStructuredSessionPrompts,
  type StructuredPromptItem
} from '../../../../../../shared/agent-session/view/structured-agent-session-message-projection'
import {
  chatApprovalFromJournal,
  type ChatApproval
} from '../../../../../../shared/native-chat/input/native-chat-interactive-prompt'
import { approvalDetailPreview } from '../../../../../../shared/agent-session/requests/prompts/agent-session-approval-detail-preview'
import type { AgentSessionPromptResponse } from '../../../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { useStructuredAgentSessionRead } from '../../../native-chat/session/structured/read/use-structured-agent-session-read'
import { useStructuredAgentSessionMutate } from '../../../native-chat/session/structured/writes/use-structured-agent-session-mutate'
import { useStructuredPromptResponseHold } from '../../../native-chat/prompts/use-structured-prompt-response-hold'
import { respondToStructuredAgentSessionPrompt } from '../../../native-chat/prompts/structured-agent-session-prompt-response'

export type AiVaultStructuredApprovalState = {
  approval: ChatApproval | null
  detailPreview: string | null
  isQuestion: boolean
  isSubmitting: boolean
  chooseOption: (optionId: string) => void
}

/**
 * Subscribes to a live structured session only while its permission bubble is mounted,
 * allowing one-click approval directly from the right-sidebar Apple bubble stack.
 */
export function useAiVaultStructuredApproval({
  sessionId,
  target
}: {
  sessionId: string
  target: RuntimeClientTarget
}): AiVaultStructuredApprovalState {
  const read = useStructuredAgentSessionRead({
    sessionId,
    target,
    isVisible: true,
    isViewed: false
  })
  const stateRef = useRef(read.state)
  useEffect(() => {
    stateRef.current = read.state
  }, [read.state])

  const { admit } = useStructuredAgentSessionMutate({ sessionId, target, stateRef })
  const respond = useCallback(
    (item: StructuredPromptItem, response: AgentSessionPromptResponse) =>
      respondToStructuredAgentSessionPrompt({ item, response, action: admit() }),
    [admit]
  )
  const hold = useStructuredPromptResponseHold(respond)

  const [prompt] = pendingStructuredSessionPrompts({
    journalItems: read.state.items,
    currentRequests: read.state.currentRequests,
    actionablePromptIds: read.state.actionablePromptIds
  })

  const approvalPrompt = prompt?.body.kind === 'approval' ? prompt : null
  const approvalBody = prompt?.body.kind === 'approval' ? prompt.body : null
  const approval = approvalBody ? chatApprovalFromJournal(approvalBody) : null
  const detailPreview = approvalBody?.detail
    ? (approvalDetailPreview(approvalBody.detail).split('\n')[0] ?? null)
    : null

  const chooseOption = useCallback(
    (optionId: string) => {
      if (!approvalPrompt) {
        return
      }
      void hold.respond(approvalPrompt, { kind: 'option', optionId })
    },
    [approvalPrompt, hold]
  )

  return {
    approval,
    detailPreview,
    isQuestion: prompt?.body.kind === 'question',
    isSubmitting: approvalPrompt ? hold.holds(approvalPrompt) : false,
    chooseOption
  }
}
