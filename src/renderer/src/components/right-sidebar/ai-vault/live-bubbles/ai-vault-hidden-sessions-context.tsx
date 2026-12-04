import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { AiVaultSession } from '../../../../../../shared/ai-vault/contracts/ai-vault-types'
import {
  addHiddenAiVaultSessionId,
  readHiddenAiVaultSessionIds,
  writeHiddenAiVaultSessionIds
} from './ai-vault-hidden-sessions-store'

type HideAiVaultSessionFn = ((sessionId: string) => void) | null

const AiVaultHiddenSessionsContext = createContext<HideAiVaultSessionFn>(null)

export const AiVaultHiddenSessionsProvider = AiVaultHiddenSessionsContext.Provider

export function useHideAiVaultSession(): HideAiVaultSessionFn {
  return useContext(AiVaultHiddenSessionsContext)
}

export function useAiVaultHiddenSessions(
  sessions: readonly AiVaultSession[],
  searching: boolean
): {
  visibleSessions: readonly AiVaultSession[]
  hiddenSessionCount: number
  hideSession: (sessionId: string) => void
  restoreHiddenSessions: () => void
} {
  const [hiddenSessionIds, setHiddenSessionIds] = useState<ReadonlySet<string>>(
    readHiddenAiVaultSessionIds
  )
  const hideSession = useCallback((sessionId: string) => {
    setHiddenSessionIds((previous) => {
      const next = addHiddenAiVaultSessionId(previous, sessionId)
      writeHiddenAiVaultSessionIds(next)
      return next
    })
  }, [])
  const restoreHiddenSessions = useCallback(() => {
    const empty = new Set<string>()
    writeHiddenAiVaultSessionIds(empty)
    setHiddenSessionIds(empty)
  }, [])
  const visibleSessions = useMemo(() => {
    if (searching || hiddenSessionIds.size === 0) {
      return sessions
    }
    return sessions.filter((session) => !hiddenSessionIds.has(session.id))
  }, [hiddenSessionIds, searching, sessions])
  const hiddenSessionCount = searching ? 0 : sessions.length - visibleSessions.length
  return { visibleSessions, hiddenSessionCount, hideSession, restoreHiddenSessions }
}

export function AiVaultHiddenSessionsScope({
  searching,
  hiddenCount,
  onHide,
  onRestore,
  children
}: {
  searching: boolean
  hiddenCount: number
  onHide: (sessionId: string) => void
  onRestore: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <>
      {!searching && hiddenCount > 0 ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-sidebar-border/70 bg-sidebar-accent/25 px-3 py-1.5 text-2xs text-muted-foreground">
          <span>已隐藏 {hiddenCount} 个会话气泡</span>
          <button
            type="button"
            onClick={onRestore}
            className="rounded-full border border-border bg-background/80 px-2 py-0.5 text-3xs font-medium text-foreground shadow-xs transition-colors motion-reduce:transition-none hover:bg-accent"
          >
            全部恢复
          </button>
        </div>
      ) : null}
      <AiVaultHiddenSessionsProvider value={searching ? null : onHide}>
        {children}
      </AiVaultHiddenSessionsProvider>
    </>
  )
}
