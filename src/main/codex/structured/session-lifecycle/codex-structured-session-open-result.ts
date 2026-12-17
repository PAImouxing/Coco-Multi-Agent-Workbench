import type { StructuredAgentSessionProviderOpenResult } from '../../../native-chat/agent-session-wire/startup/structured-agent-session-provider-open-contract'
import type { CodexAppServerConnection } from '../../app-server/codex-app-server-connection-types'
import { codexProviderHandleLink } from '../acquisition/codex-structured-owner-identity'
import { reportedCodexSessionOptions } from '../catalog/codex-structured-session-options'
import { recordCodexThreadReady } from '../../diagnostics/codex-timing-diagnostics'
import type {
  CodexSession,
  CodexStructuredSessionAdapterDeps
} from './codex-structured-session-state'
import type { CodexOpenedThread } from '../threads/codex-structured-thread-open'

export function finalizeCodexOpenResult(params: {
  sessionId: string
  connection: CodexAppServerConnection
  session: CodexSession
  opened: Pick<CodexOpenedThread, 'threadId' | 'supersededThreadId'>
  resumeThreadId: string | null
  fence: number
  deps: CodexStructuredSessionAdapterDeps
  initializeMs: number
  threadOpenMs: number
  openStartedAt: number
  keptRunning: boolean
}): StructuredAgentSessionProviderOpenResult {
  const { sessionId, connection, session, opened, resumeThreadId, fence, deps } = params
  const { threadId, supersededThreadId } = opened
  recordCodexThreadReady({
    sessionId,
    ...(connection.launchPath ? { path: connection.launchPath } : {}),
    ...(connection.connectDurationMs !== undefined
      ? { connectMs: connection.connectDurationMs }
      : {}),
    initializeMs: params.initializeMs,
    threadOpenMs: params.threadOpenMs,
    openTotalMs: Math.max(0, Date.now() - params.openStartedAt),
    resumed: !supersededThreadId && resumeThreadId !== null,
    keptRunning: params.keptRunning
  })
  return {
    link: codexProviderHandleLink({
      threadId,
      ...(supersededThreadId
        ? { resumed: false, supersedesThreadId: supersededThreadId }
        : { resumed: resumeThreadId !== null }),
      fence,
      linkId: deps.mintLinkId?.(),
      observedAt: deps.now?.() ?? Date.now()
    }),
    reportedOptions: reportedCodexSessionOptions(session)
  }
}
