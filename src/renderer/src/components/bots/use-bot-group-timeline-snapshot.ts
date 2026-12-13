import { useEffect } from 'react'
import type { BotGroupMessage } from '../../../../shared/bots/bot-group-schema'
import type { BotGroupSession } from './BotGroupSessionReader'

export type BotGroupTimelineSnapshot = {
  messages: readonly BotGroupMessage[]
  activeOperationIds: ReadonlySet<string>
}

export type BotGroupChatProps = {
  roomId: string
  tabId: string
  isVisible: boolean
  isFocusedGroup: boolean
  embeddedInCocoShell?: boolean
  onTimelineSnapshot?: (snapshot: BotGroupTimelineSnapshot) => void
}

export function useBotGroupTimelineSnapshot(
  messages: readonly BotGroupMessage[],
  sessions: ReadonlyMap<string, BotGroupSession>,
  onTimelineSnapshot?: (snapshot: BotGroupTimelineSnapshot) => void
): void {
  useEffect(() => {
    if (!onTimelineSnapshot) {
      return
    }
    const activeOperationIds = new Set<string>()
    for (const message of messages) {
      for (const turn of message.turns) {
        if (
          turn.reply === undefined &&
          !turn.answer &&
          !turn.revoked &&
          !turn.error &&
          !turn.failure &&
          sessions.get(turn.sessionId)?.isWorking
        ) {
          activeOperationIds.add(turn.operationId)
        }
      }
    }
    onTimelineSnapshot({ messages, activeOperationIds })
  }, [messages, onTimelineSnapshot, sessions])
}
