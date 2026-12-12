import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { runWithFinally } from './coco-async-finally'
import { useAppStore } from '@/store/index'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import type {
  ContextDiagnosticsScope,
  ContextDiagnosticsSnapshot,
  ContextGuardrailKind
} from '../../../../shared/agent-usage/rate-limits/context-diagnostics-types'
import {
  buildActiveSessionContextOverview,
  resolveActiveConversationFromTab,
  type ActiveConversationRef,
  type ActiveSessionContextOverview
} from '../right-sidebar/quota/context-diagnostics-model'
import {
  buildLocalUsageReport,
  type LocalUsageReport
} from '../right-sidebar/quota/quota-local-usage-model'
import type { NativeChatContextUsageSummary } from '../../../../shared/native-chat/native-chat-context-usage-summary'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  buildAgentTokenSummary,
  mergeLiveContextIntoOverview,
  type CocoAgentTokenSummary
} from './coco-codex-context-helper'

export type CocoContextDiagnosticsModel = {
  scope: ContextDiagnosticsScope
  setScope: (next: ContextDiagnosticsScope) => void
  hasActiveConversation: boolean
  overview: ActiveSessionContextOverview
  liveContextRows: NativeChatContextUsageSummary['rows']
  localUsage: LocalUsageReport
  tokenSummary: CocoAgentTokenSummary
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

export function useCocoContextDiagnostics(params: {
  agentId: string
  popoverOpen: boolean
  liveContextUsage?: NativeChatContextUsageSummary | null
  canCompact?: boolean
  onCompact?: () => Promise<{ ok: boolean; error: string | null }>
}): CocoContextDiagnosticsModel {
  const { agentId, popoverOpen, liveContextUsage = null, canCompact = false, onCompact } = params
  const frontTab = useAppStore(selectFrontTab)
  const claudeSummary = useAppStore((s) => s.claudeUsageSummary)
  const codexSummary = useAppStore((s) => s.codexUsageSummary)
  const vaultSessions = useCocoCodexShellStore((s) => s.vaultSessions)
  const setVaultSessions = useCocoCodexShellStore((s) => s.setVaultSessions)
  const activeSessionId = useCocoCodexShellStore((s) => s.activeSessionId)
  const recentSessions = useCocoCodexShellStore((s) => s.recentSessions)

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

  const [scope, setScope] = useState<ContextDiagnosticsScope>(() =>
    hasActiveConversation ? 'current' : 'global'
  )
  const [snapshot, setSnapshot] = useState<ContextDiagnosticsSnapshot | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [compacting, setCompacting] = useState(false)
  const [togglingGuardrail, setTogglingGuardrail] = useState<ContextGuardrailKind | null>(null)
  const [guardrailError, setGuardrailError] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // 欢迎页无活跃会话时，切到全局视图避免呈现空洞的“未选中对话标签页”
  useEffect(() => {
    if (!hasActiveConversation && scope === 'current') {
      setScope('global')
    }
  }, [hasActiveConversation, scope])

  const loadDiagnostics = useCallback(
    async (targetScope: ContextDiagnosticsScope) => {
      try {
        const snap = await window.api.rateLimits?.getContextDiagnostics?.({
          scope: targetScope,
          sessionIds: [...activeConversation.sessionIds]
        })
        if (snap) {
          setSnapshot(snap)
        }
      } catch {
        // 浏览器预览或无本地诊断源时静默降级
      }
    },
    [activeConversation.sessionIds]
  )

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
          loadDiagnostics(scope)
        ])
        if (vaultRes && Array.isArray(vaultRes.sessions)) {
          setVaultSessions(vaultRes.sessions)
        }
        setNowMs(Date.now())
      },
      () => setRefreshing(false)
    )
  }, [refreshing, loadDiagnostics, scope, setVaultSessions])

  // 首次挂载仅做一次轻量本地只读采样（零网络请求）
  useEffect(() => {
    void loadDiagnostics(scope)
  }, [loadDiagnostics, scope])

  // 浮层打开时刷新时间戳（用于 TTL 倒计时显示），并按需同步最新本地诊断
  useEffect(() => {
    if (!popoverOpen) {
      return
    }
    setNowMs(Date.now())
    void loadDiagnostics(scope)
  }, [popoverOpen, loadDiagnostics, scope])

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
              scope,
              sessionId: activeConversation.sessionIds[0] ?? null
            })
            if (!result.ok) {
              setGuardrailError(result.error ?? '护栏切换失败。')
            }
            await loadDiagnostics(scope)
          } catch (err) {
            setGuardrailError(err instanceof Error ? err.message : '护栏切换失败。')
          }
        },
        () => setTogglingGuardrail(null)
      )
    },
    [activeConversation.sessionIds, loadDiagnostics, scope, togglingGuardrail]
  )

  const overview = useMemo(() => {
    const base = buildActiveSessionContextOverview(vaultSessions, nowMs, {
      scope,
      activeConversation
    })
    return mergeLiveContextIntoOverview(base, liveContextUsage, agentId)
  }, [vaultSessions, nowMs, scope, activeConversation, liveContextUsage, agentId])

  const localUsage = useMemo(
    () => buildLocalUsageReport(vaultSessions, nowMs),
    [vaultSessions, nowMs]
  )

  const tokenSummary = useMemo(
    () =>
      buildAgentTokenSummary({
        agentId,
        vaultSessions,
        localUsage,
        claudeSummary,
        codexSummary
      }),
    [agentId, vaultSessions, localUsage, claudeSummary, codexSummary]
  )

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
    scope,
    setScope,
    hasActiveConversation,
    overview,
    liveContextRows: liveContextUsage?.rows ?? EMPTY_CONTEXT_ROWS,
    localUsage,
    tokenSummary,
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
