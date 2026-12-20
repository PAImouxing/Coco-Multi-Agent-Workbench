import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '../native-chat/native-chat-view-types'
import {
  buildCrossModelRepairDraft,
  countUrgentFindings,
  isDesktopBridgeReviewIdentifier,
  shouldAutoRepairFromReview
} from '../../../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewFocus,
  CrossModelReviewGuardMode,
  CrossModelReviewRecord,
  CrossModelReviewRequest,
  CrossModelReviewTargetMode
} from '../../../../shared/pipelines/cross-model-review-types'
import type { PipelineModelOption } from '../../../../shared/pipelines/pipeline-types'
import { useCocoCodexShellStore, type CocoAgentEntry } from './coco-codex-shell-store'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import { buildCocoSessionScopedDraftKey } from './coco-gemini-channels'

export type CocoReviewChipSummary = {
  label: string
  tone: 'idle' | 'running' | 'pass' | 'warn' | 'auto-repaired'
}

export function buildReviewChipSummary(params: {
  guardMode: CrossModelReviewGuardMode
  catalogLoaded: boolean
  distinctEngineCount: number
  activeRecord: CrossModelReviewRecord | null
  elapsedSec: number
  autoRepairTriggeredId: string | null
}): CocoReviewChipSummary {
  const { guardMode, catalogLoaded, distinctEngineCount, activeRecord, elapsedSec } = params
  const prefix =
    guardMode === 'auto-repair' ? '托管' : guardMode === 'smart-guard' ? '护航' : '评审'
  if (catalogLoaded && distinctEngineCount < 2 && guardMode !== 'manual') {
    return { label: `${prefix} · 自动暂停`, tone: 'idle' }
  }
  if (activeRecord?.status === 'running') {
    return { label: `${prefix} · 评审中 ${elapsedSec}s`, tone: 'running' }
  }
  if (activeRecord?.status === 'done') {
    if (activeRecord.verdict === 'pass') {
      return { label: `${prefix} · 已复核所选范围`, tone: 'pass' }
    }
    if (params.autoRepairTriggeredId && params.autoRepairTriggeredId === activeRecord.reviewId) {
      return { label: `${prefix} · 已提交 1/1 · 待验证`, tone: 'auto-repaired' }
    }
    const urgent = countUrgentFindings(activeRecord)
    return {
      label: urgent > 0 ? `${prefix} · ${urgent} 项待修` : `${prefix} · 评审完成`,
      tone: urgent > 0 ? 'warn' : 'pass'
    }
  }
  return { label: prefix, tone: 'idle' }
}

/** 判断当前会话/代理是否归属 Gemini 桌面端桥接，全链路禁止跨模型评审与自动修补。 */
export function isGeminiDesktopBridgeReviewBlocked(params: {
  authorAgentId?: string | null
  sessionId?: string | null
  reviewerModelId?: string | null
}): boolean {
  if (
    isDesktopBridgeReviewIdentifier(params.authorAgentId) ||
    isDesktopBridgeReviewIdentifier(params.reviewerModelId)
  ) {
    return true
  }
  const shell = useCocoCodexShellStore.getState()
  const session = params.sessionId
    ? shell.recentSessions.find((i) => i.id === params.sessionId)
    : null
  return (
    (session?.agentId === 'gemini' && session.geminiChannel === 'desktop-bridge') ||
    (params.authorAgentId === 'gemini' && shell.geminiChannel === 'desktop-bridge')
  )
}

/** 处理自动评审完成后的智能护航备草稿或全自动 1 轮熔断打回。 */
export function dispatchAutoReviewFollowUp(params: {
  guardMode: CrossModelReviewGuardMode
  record: CrossModelReviewRecord
  bridge: Pick<NativeChatEmbeddedBridge, 'canSend' | 'isWorking' | 'send'> | null
  autoRepairRoundsUsedRef: React.MutableRefObject<number>
  nextTurnIsAutoRepairRef: React.MutableRefObject<boolean>
  onAutoRepairTriggered: (reviewId: string) => void
  isCurrent: () => boolean
}): void {
  const { guardMode, record, bridge, autoRepairRoundsUsedRef, nextTurnIsAutoRepairRef } = params
  if (
    isGeminiDesktopBridgeReviewBlocked({
      authorAgentId: record.authorAgentId,
      sessionId: record.sessionKey,
      reviewerModelId: record.reviewerModelId
    })
  ) {
    return
  }
  const urgentCount = countUrgentFindings(record)
  if (
    shouldAutoRepairFromReview({
      guardMode,
      record,
      autoRepairRoundsUsed: autoRepairRoundsUsedRef.current
    }) &&
    !record.sameEngineFallback &&
    bridge?.canSend &&
    !bridge.isWorking
  ) {
    // 1-round hard fuse prevents auto-repair -> auto-review infinite loops.
    autoRepairRoundsUsedRef.current += 1
    nextTurnIsAutoRepairRef.current = true
    const repairDraft = buildCrossModelRepairDraft(record)
    void (async () => {
      let accepted = false
      try {
        accepted = Boolean(await bridge.send(repairDraft))
      } catch {
        accepted = false
      }
      if (!params.isCurrent()) {
        return
      }
      if (!accepted) {
        nextTurnIsAutoRepairRef.current = false
        toast.warning('修补提交失败，建议保留在评审报告中，可手动追加')
        return
      }
      params.onAutoRepairTriggered(record.reviewId)
      toast.info('修补请求已提交，尚未验证')
    })()
    return
  }
  if (guardMode !== 'manual' && urgentCount > 0) {
    toast.warning('有待处理的评审建议，可在评审中追加至草稿')
  }
}

export function resolveReviewScopeKey(
  worktreeId: string | undefined,
  sessionId: string,
  agentId: string
): string {
  const store = useCocoCodexShellStore.getState()
  const session = store.recentSessions.find((item) => item.id === sessionId) ?? null
  return buildCocoSessionScopedDraftKey({
    worktreeId,
    sessionId,
    agentId,
    geminiChannel: store.geminiChannel,
    activeSession: session,
    messageCount: session ? (store.messagesBySession[session.id]?.length ?? 0) : 0,
    apiTokens: useCocoApiTokensStore.getState().tokens
  })
}

export function useCocoReviewScopeKey(
  worktreeId: string | undefined,
  sessionKey: string,
  authorAgentId: string
): string {
  const geminiChannel = useCocoCodexShellStore((s) => s.geminiChannel)
  const activeSession = useCocoCodexShellStore(
    (s) => s.recentSessions.find((item) => item.id === sessionKey) ?? null
  )
  const msgCount = useCocoCodexShellStore((s) =>
    activeSession ? (s.messagesBySession[activeSession.id]?.length ?? 0) : 0
  )
  const apiTokens = useCocoApiTokensStore((s) => s.tokens)
  return buildCocoSessionScopedDraftKey({
    worktreeId,
    sessionId: sessionKey,
    agentId: authorAgentId,
    geminiChannel,
    activeSession,
    messageCount: msgCount,
    apiTokens
  })
}

export function buildReviewSubmittedEvidence(reviewId: string, sessionKey: string) {
  return {
    id: `repair-submitted:${reviewId}`,
    kind: 'repair' as const,
    title: '修补请求已提交',
    detail: '未收到执行结果，原问题仍保留',
    refId: `F-${reviewId.slice(0, 8)}`,
    summaryLines: [
      `仅收到请求回执 · 关联 R-${reviewId.slice(0, 8)}`,
      '尚无变更或检查结果。',
      '自动修补额度  1 / 1'
    ],
    repairState: 'submitted' as const,
    relatedReviewId: `review:${reviewId}`,
    sourceSessionId: sessionKey
  }
}

export function formatGuardModeToast(mode: CrossModelReviewGuardMode): string {
  if (mode === 'auto-repair') {
    return '已切换跨模型把关模式：全自动托管（遇 P0/P1 自动修 1 轮）'
  }
  if (mode === 'smart-guard') {
    return '已切换跨模型把关模式：智能护航（自动只读复核，有缺陷备草稿）'
  }
  return '已切换跨模型把关模式：手动点审'
}

export function usePipelineReviewerCatalog(customAgents: readonly CocoAgentEntry[]) {
  const [models, setModels] = useState<PipelineModelOption[]>([])
  const [loaded, setLoaded] = useState(false)
  const hints = useMemo(
    () =>
      customAgents.flatMap((i) =>
        i.kind === 'cli' || i.kind === 'web'
          ? [{ id: i.id, name: i.name, kind: i.kind, commandOrUrl: i.commandOrUrl }]
          : []
      ),
    [customAgents]
  )
  const refresh = useCallback(async () => {
    const api = window.api?.pipelines
    if (!api?.catalog) {
      return
    }
    try {
      const snap = await api.catalog(hints)
      setModels(snap.models ?? [])
    } catch {
      setModels([])
    }
    setLoaded(true)
  }, [hints])
  useEffect(() => {
    void refresh()
  }, [refresh])
  return { models, loaded, hints, refresh }
}

export function useReviewElapsedSeconds(record: CrossModelReviewRecord | null): number {
  const [elapsedSec, setElapsedSec] = useState(0)
  useEffect(() => {
    if (record?.status !== 'running') {
      return
    }
    const tick = (): void =>
      setElapsedSec(Math.max(1, Math.floor((Date.now() - record.startedAt) / 1000)))
    tick()
    return installWindowVisibilityInterval({ run: tick, intervalMs: 1000 })
  }, [record?.status, record?.startedAt])
  return elapsedSec
}

export function buildCrossModelReviewRequest(params: {
  sessionKey: string
  workDir: string
  targetMode: CrossModelReviewTargetMode
  payload: NativeChatCrossModelReviewPayload | null
  authorAgentId: string
  authorModelName?: string
  reviewerModelId?: string
  focus: CrossModelReviewFocus
  includeGitDiff: boolean
  customSnippet: string
  triggeredAutomatically?: boolean
  customAgents: CrossModelReviewRequest['customAgents']
}): CrossModelReviewRequest {
  if (
    isDesktopBridgeReviewIdentifier(params.reviewerModelId) ||
    isDesktopBridgeReviewIdentifier(params.authorAgentId)
  ) {
    throw new Error('全链路拦截：跨模型评审与自动修补禁止使用 Gemini 桌面端桥接通道。')
  }
  return {
    sessionKey: params.sessionKey,
    workDir: params.workDir,
    targetMode: params.targetMode,
    messageId: params.payload?.messageId,
    authorAgentId: params.authorAgentId,
    authorModelName: params.payload?.authorModel || params.authorModelName,
    reviewerModelId: params.reviewerModelId,
    focus: params.focus,
    includeGitDiff: params.targetMode === 'workspace-diff' ? true : params.includeGitDiff,
    userPrompt: params.payload?.userPrompt ?? undefined,
    assistantMarkdown: params.payload?.assistantMarkdown ?? undefined,
    customSnippet: params.targetMode === 'workspace-diff' ? params.customSnippet : undefined,
    triggeredAutomatically: Boolean(params.triggeredAutomatically),
    customAgents: params.customAgents
  }
}
