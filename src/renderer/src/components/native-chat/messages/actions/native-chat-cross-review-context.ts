import { createContext } from 'react'

export type NativeChatCrossModelReviewTrigger = (payload: {
  messageId: string
  assistantMarkdown: string
  authorModel?: string
}) => void

/** 仅由 Coco 嵌入壳注入；非 Coco 宿主保持 null，对原生对话零侵入。 */
export const NativeChatCrossModelReviewContext =
  createContext<NativeChatCrossModelReviewTrigger | null>(null)
