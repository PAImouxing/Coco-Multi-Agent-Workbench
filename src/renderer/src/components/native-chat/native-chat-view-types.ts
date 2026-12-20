import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { NativeChatSession } from '../../../../shared/native-chat/native-chat-types'
import type { NativeChatContextUsageSummary } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import type { SessionOptionDescriptor } from '../../../../shared/native-chat/input/native-chat-session-options'
import type { NativeChatContextMenuActions } from './pane/actions/use-native-chat-context-menu'

export type NativeChatEmbeddedBridge = {
  tabId: string
  sessionId: string
  isWorking: boolean
  canStop: boolean
  canSend: boolean
  canCompact: boolean
  sendBlockedReason: string | null
  contextUsage: NativeChatContextUsageSummary | null
  optionSnapshot?: readonly SessionOptionDescriptor[]
  dispatchedEffortByMessageId?: Readonly<Record<string, string>>
  send: (text: string) => boolean | 'queued' | Promise<boolean>
  stop: () => void
  compact: () => Promise<{ ok: boolean; error: string | null }>
  setOption: (id: string, value: string | boolean) => Promise<boolean>
  getPrecedingUserPrompt?: (messageId: string) => string | null
}

export type NativeChatCrossModelReviewPayload = {
  messageId: string
  assistantMarkdown: string
  userPrompt: string | null
  authorModel?: string
}

export type NativeChatEmbeddedHostOptions = {
  hidePaneHeader?: boolean
  hideComposer?: boolean
  onBridgeChange?: (bridge: NativeChatEmbeddedBridge | null) => void
  onCrossModelReviewMessage?: (payload: NativeChatCrossModelReviewPayload) => void
  onAssistantTurnCompleted?: (payload: NativeChatCrossModelReviewPayload) => void
  onTurnEnded?: () => void
}

export type NativeChatBridgeViewProps = {
  mode?: 'bridge'
  /** The terminal tab hosting the agent. paneKey is `${tabId}:${leafId}`. */
  terminalTabId: string
  isVisible: boolean
  /** This pane's split group holds focus; a revealed sibling column must not take the caret. */
  isFocusedGroup: boolean
  paneKey?: string
  targetPtyId?: string | null
  launchAgent?: TuiAgent | null
  /** Trusted title/foreground fallback for manually-started agents. */
  resolvedAgent?: TuiAgent | null
  /** Whether this pane owns the tab's launch draft; false for split siblings. */
  ownsTabWideLaunchDraft: boolean
  onSwitchToTerminal?: () => void
  /** The user's text on the agent's input line: '' when it is empty, null when unreadable. */
  readTerminalDraft?: () => string | null
  contextMenuActions?: Omit<NativeChatContextMenuActions, 'onPaste'>
}

export type NativeChatStructuredViewProps = {
  mode: 'structured'
  tabId: string
  groupId?: string
  sessionId: string
  target: RuntimeClientTarget
  agent: AgentType
  isVisible: boolean
  /** This pane's split group holds focus; a revealed sibling column must not take the caret. */
  isFocusedGroup: boolean
  contextMenuActions?: Omit<NativeChatContextMenuActions, 'onPaste'>
  embeddedHost?: NativeChatEmbeddedHostOptions
}

export type NativeChatResolvedViewProps = {
  paneKey: string
  agent: NativeChatSession['agent']
  sessionId: string | null
  transcriptPath: string | null
  isVisible: boolean
  /** This pane's split group holds focus; a revealed sibling column must not take the caret. */
  isFocusedGroup: boolean
  targetPtyId: string | null
  terminalTabId: string
  ownsTabWideLaunchDraft: boolean
  onSwitchToTerminal?: () => void
  /** The user's text on the agent's input line: '' when it is empty, null when unreadable. */
  readTerminalDraft?: () => string | null
  contextMenuActions?: Omit<NativeChatContextMenuActions, 'onPaste'>
}

export type NativeChatViewProps = NativeChatBridgeViewProps | NativeChatStructuredViewProps
