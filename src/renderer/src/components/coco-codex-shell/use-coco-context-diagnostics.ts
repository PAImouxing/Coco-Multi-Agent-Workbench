import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { runWithFinally } from './coco-async-finally'
import { useAppStore } from '@/store/index'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import type {
  ContextDiagnosticsSnapshot,
  ContextGuardrailKind
} from '../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import {
  buildActiveSessionContextOverview,
  resolveActiveConversationFromTab,
  type ActiveConversationRef,
  type ActiveSessionContextOverview
} from '../right-sidebar/quota/context-diagnostics-model'
import type { NativeChatContextUsageSummary } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { mergeLiveContextIntoOverview } from './coco-codex-context-helper'

export type CocoContextDiagnosticsModel = {
  hasActiveConversation: boolean
  overview: ActiveSessionContextOverview
  liveContextRows: NativeChatContextUsageSummary['rows']
  snapshot: ContextDiagnosticsSnapshot | null
  refreshing: boolean
  canCompact: boolean
  compacting: boolean
  compactNow: () => Promise<void>
  togglingGuardrail: ContextGuardrailKind | null
  guardrailError: string | null
  refreshContext: () => Promise<void>
  toggleGuardrail: (guardrail: ContextGuardrailKind, nextEnabled: boolean) => Promise<void>
}

const EMPTY_CONTEXT_ROWS: NativeChatContextUsageSummary['rows'] = []
const FIXED_SCOPE = 'current' as const

export function useCocoContextDiagnostics(params: {
  agentId: string
  popoverOpen: boolean
  liveContextUsage?: NativeChatContextUsageSummary | null
  canCompact?: boolean
  onCompact?: () => Promise<{ ok: boolean; error: string | null }>
}): CocoContextDiagnosticsModel {
  const { agentId, popoverOpen, liveContextUsage = null, canCompact = false, onCompact } = params
  const frontTab = useAppStore(selectFrontTab)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)
  const localMessageCount = useCocoCodexShellStore((s) =>
    s.activeSessionId ? (s.messagesBySession[s.activeSessionId]?.length ?? 0) : 0
  )

  const activeConversation = useMemo<ActiveConversationRef>(() => {
    const tabConv = resolveActiveConversationFromTab(frontTab)
    if (tabConv.isChatTab && tabConv.sessionIds.length > 0) {
      return tabConv
    }
    if (activeSessionId) {
      const matchedRecent = recentSessions.find((s) => s.id === activeSessionId)
      const matchedVault = vaultSessions.find(
        (vs) => vs.id === activeSessionId || vs.sessionId === activeSessionId
      )
      const ids = Array.from(
        new Set(
          [
            matchedVault?.sessionId,
            matchedVault?.id,
            matchedRecent?.nativeTabId,
            activeSessionId
          ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        )
      )
      if (ids.length > 0) {
        return {
          isChatTab: true,
          sessionIds: ids,
          agent: matchedVault?.agent ?? matchedRecent?.agentId ?? agentId,
          label: matchedRecent?.title ?? matchedVault?.title ?? null
        }
      }
    }
    return tabConv
  }, [frontTab, activeSessionId, recentSessions, vaultSessions, agentId])

  const hasActiveConversation =
    activeConversation.isChatTab && activeConversation.sessionIds.length > 0

  const [snapshot, setSnapshot] = useState<ContextDiagnosticsSnapshot | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [compacting, setCompacting] = useState(false)
  const [togglingGuardrail, setTogglingGuardrail] = useState<ContextGuardrailKind | null>(null)
  const [guardrailError, setGuardrailError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const loadDiagnostics = useCallback(async () => {
    try {
      const snap = await window.api.rateLimits?.getContextDiagnostics?.({
        scope: FIXED_SCOPE,
        sessionIds: [...activeConversation.sessionIds],
        includeSafety: true
      })
      if (snap) {
        setSnapshot(snap)
      }
    } catch {
      // 浏览器预览或无本地诊断源时静默降级
    }
  }, [activeConversation.sessionIds])

  const refreshContext = useCallback(async () => {
    if (refreshing) {
      return
    }
    setRefreshing(true)
    setGuardrailError(null)
    await runWithFinally(
      async () => {
        const [vaultRes] = await Promise.all([
          window.api.aiVault?.listSessions?.().catch(() => null) ?? Promise.resolve(null),
          loadDiagnostics()
        ])
        if (vaultRes && Array.isArray(vaultRes.sessions)) {
          setVaultSessions(vaultRes.sessions)
        }
        setNowMs(Date.now())
      },
      () => setRefreshing(false)
    )
  }, [refreshing, loadDiagnostics, setVaultSessions])

  // 首次挂载仅做一次轻量本地只读采样（零网络请求）
  useEffect(() => {
    void loadDiagnostics()
  }, [loadDiagnostics])

  // 浮层打开时刷新时间戳（用于 TTL 倒计时显示），并按需同步最新本地诊断
  useEffect(() => {
    if (!popoverOpen) {
      return
    }
    setNowMs(Date.now())
    void loadDiagnostics()
  }, [popoverOpen, loadDiagnostics])

  const toggleGuardrail = useCallback(
    async (guardrail: ContextGuardrailKind, nextEnabled: boolean) => {
      const toggleFn = window.api.rateLimits?.toggleContextGuardrail
      if (togglingGuardrail || !toggleFn) {
        return
      }
      setTogglingGuardrail(guardrail)
      setGuardrailError(null)
      await runWithFinally(
        async () => {
          try {
            const result = await toggleFn({
              guardrail,
              enabled: nextEnabled,
              scope: FIXED_SCOPE,
              sessionId: activeConversation.sessionIds[0] ?? null
            })
            if (!result.ok) {
              setGuardrailError(result.error ?? '护栏切换失败。')
            }
            await loadDiagnostics()
          } catch (err) {
            setGuardrailError(err instanceof Error ? err.message : '护栏切换失败。')
          }
        },
        () => setTogglingGuardrail(null)
      )
    },
    [activeConversation.sessionIds, loadDiagnostics, togglingGuardrail]
  )

  const overview = useMemo(() => {
    const base = buildActiveSessionContextOverview(vaultSessions, nowMs, {
      scope: FIXED_SCOPE,
      activeConversation
    })
    return mergeLiveContextIntoOverview(base, liveContextUsage, agentId, localMessageCount)
  }, [vaultSessions, nowMs, activeConversation, liveContextUsage, agentId, localMessageCount])

  const compactNow = useCallback(async () => {
    if (compacting || !canCompact || !onCompact) {
      return
    }
    setCompacting(true)
    await runWithFinally(
      async () => {
        try {
          const res = await onCompact()
          if (res.ok) {
            toast.success('已发起上下文压缩（/compact）')
          } else {
            toast.info(res.error || '当前对话暂不支持压缩上下文')
          }
        } catch (err) {
          toast.error(err instanceof Error ? err.message : '上下文压缩失败')
        }
      },
      () => setCompacting(false)
    )
  }, [compacting, canCompact, onCompact])

  return {
    hasActiveConversation,
    overview,
    liveContextRows: liveContextUsage?.rows ?? EMPTY_CONTEXT_ROWS,
    snapshot,
    refreshing,
    canCompact: Boolean(canCompact && onCompact),
    compacting,
    compactNow,
    togglingGuardrail,
    guardrailError,
    refreshContext,
    toggleGuardrail
  }
}
