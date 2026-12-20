import { createContext } from 'react'
import type { SessionOptionDescriptor } from '../../../../../../shared/native-chat/input/native-chat-session-options'

const EFFORT_LABELS: Readonly<Record<string, string>> = {
  none: '关闭',
  minimal: '极低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最高'
}

export type NativeChatDispatchedEffortMap = Readonly<Record<string, string>>

export const EMPTY_DISPATCHED_EFFORT_MAP: NativeChatDispatchedEffortMap = Object.freeze({})

/** Provides per-message client-dispatched Codex reasoning effort to assistant metadata rows. */
export const NativeChatDispatchedEffortContext = createContext<NativeChatDispatchedEffortMap>(
  EMPTY_DISPATCHED_EFFORT_MAP
)

export function extractDispatchedEffortFromOptions(
  optionSnapshot?: readonly SessionOptionDescriptor[]
): string | null {
  if (!optionSnapshot || optionSnapshot.length === 0) {
    return null
  }
  const effortOpt = optionSnapshot.find(
    (opt) => (opt.id === 'effort' || opt.category === 'thought_level') && opt.kind.type === 'select'
  )
  if (!effortOpt || effortOpt.kind.type !== 'select') {
    return null
  }
  const raw = (effortOpt.kind.currentValue ?? effortOpt.kind.reportedValue ?? '').trim()
  return raw.length > 0 ? raw : null
}

/** Reads only provider-reported effort (never local unsubmitted picker edits). */
export function extractReportedEffortFromOptions(
  optionSnapshot?: readonly SessionOptionDescriptor[]
): string | null {
  if (!optionSnapshot || optionSnapshot.length === 0) {
    return null
  }
  const effortOpt = optionSnapshot.find(
    (opt) => (opt.id === 'effort' || opt.category === 'thought_level') && opt.kind.type === 'select'
  )
  if (!effortOpt || effortOpt.kind.type !== 'select') {
    return null
  }
  const raw = (effortOpt.kind.reportedValue ?? '').trim()
  return raw.length > 0 ? raw : null
}

export function resolveDispatchedEffortForMessage(
  effortByMessageId: NativeChatDispatchedEffortMap | null | undefined,
  messageId: string
): string | null {
  if (!effortByMessageId || !messageId) {
    return null
  }
  const value = effortByMessageId[messageId]?.trim()
  return value && value.length > 0 ? value : null
}

export function formatDispatchedEffortBadge(effort: string | null | undefined): string | null {
  const normalized = effort?.trim().toLowerCase()
  if (!normalized) {
    return null
  }
  const label = EFFORT_LABELS[normalized] ?? effort?.trim()
  return label ? `已下发推理：${label}` : null
}
