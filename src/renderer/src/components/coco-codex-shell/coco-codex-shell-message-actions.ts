import type { StoreApi } from 'zustand'
import {
  persistShellSnapshot as persistSnapshot,
  type CocoChatMessage,
  type CocoCodexShellState
} from './coco-codex-shell-types'

type SetState = StoreApi<CocoCodexShellState>['setState']
type GetState = StoreApi<CocoCodexShellState>['getState']

export function createCocoShellMessageActions(
  set: SetState,
  get: GetState
): Pick<CocoCodexShellState, 'appendAssistantMessage'> {
  return {
    appendAssistantMessage: (sessionId, msg) => {
      // 防止已删除会话在迟到回调中把孤立消息写回 localStorage
      if (!get().recentSessions.some((item) => item.id === sessionId)) {
        return
      }
      const now = msg.createdAt ?? Date.now()
      const assistantMsg: CocoChatMessage = {
        id: msg.id ?? `msg-a-${now}`,
        role: 'assistant',
        content: msg.content,
        ...(msg.reasoning ? { reasoning: msg.reasoning } : {}),
        ...(msg.error ? { error: msg.error } : {}),
        agentId: msg.agentId,
        model: msg.model,
        createdAt: now
      }
      set((s) => ({
        recentSessions: s.recentSessions.map((i) =>
          i.id === sessionId ? { ...i, updatedAt: now } : i
        ),
        messagesBySession: {
          ...s.messagesBySession,
          [sessionId]: [...(s.messagesBySession[sessionId] ?? []), assistantMsg]
        }
      }))
      persistSnapshot(get())
    }
  }
}
