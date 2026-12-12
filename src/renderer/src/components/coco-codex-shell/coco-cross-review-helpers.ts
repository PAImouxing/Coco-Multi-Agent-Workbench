import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '../native-chat/native-chat-view-types'
import {
  buildCrossModelRepairDraft,
  countUrgentFindings,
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
  const {
    guardMode,
    catalogLoaded,
    distinctEngineCount,
    activeRecord,
    elapsedSec,
    autoRepairTriggeredId
  } = params
  const prefix =
    guardMode === 'auto-repair' ? '托管' : guardMode === 'smart-guard' ? '护航' : '评审'
  if (catalogLoaded && distinctEngineCount < 2 && guardMode !== 'manual') {
    return { label: `${prefix} · 单引擎待配`, tone: 'idle' }
  }
  if (activeRecord?.status === 'running') {
    return { label: `${prefix} · 评审中 ${elapsedSec}s`, tone: 'running' }
  }
  if (activeRecord?.status === 'done') {
    if (activeRecord.verdict === 'pass') {
      return { label: `${prefix} · 已复核 ✓`, tone: 'pass' }
    }
    if (autoRepairTriggeredId && autoRepairTriggeredId === activeRecord.reviewId) {
      return { label: `${prefix} · 已自动修补 1/1`, tone: 'auto-repaired' }
    }
    const urgent = countUrgentFindings(activeRecord)
    return {
      label: urgent > 0 ? `${prefix} · ${urgent} 项待修` : `${prefix} · 评审完成`,
      tone: urgent > 0 ? 'warn' : 'pass'
    }
  }
  return { label: prefix, tone: 'idle' }
}

/** 处理自动评审完成后的智能护航备草稿或全自动 1 轮熔断打回。 */
export function dispatchAutoReviewFollowUp(params: {
  guardMode: CrossModelReviewGuardMode
  record: CrossModelReviewRecord
  bridge: NativeChatEmbeddedBridge | null
  autoRepairRoundsUsedRef: React.MutableRefObject<number>
  nextTurnIsAutoRepairRef: React.MutableRefObject<boolean>
  onAutoRepairTriggered: (reviewId: string) => void
  setPendingComposerDraft: (text: string) => void
}): void {
  const {
    guardMode,
    record,
    bridge,
    autoRepairRoundsUsedRef,
    nextTurnIsAutoRepairRef,
    onAutoRepairTriggered,
    setPendingComposerDraft
  } = params
  const urgentCount = countUrgentFindings(record)
  if (
    shouldAutoRepairFromReview({
      guardMode,
      record,
      autoRepairRoundsUsed: autoRepairRoundsUsedRef.current
    }) &&
    bridge?.canSend
  ) {
    // 1-round hard fuse prevents auto-repair -> auto-review infinite loops.
    autoRepairRoundsUsedRef.current += 1
    nextTurnIsAutoRepairRef.current = true
    onAutoRepairTriggered(record.reviewId)
    const repairDraft = buildCrossModelRepairDraft(record)
    void Promise.resolve(bridge.send(repairDraft)).then((ok) => {
      if (!ok) {
        nextTurnIsAutoRepairRef.current = false
        setPendingComposerDraft(repairDraft)
        toast.warning('全自动修补发送受阻，已将修补意见备入输入框草稿')
      } else {
        toast.info(`跨模型检出 ${urgentCount} 项 P0/P1，已自动打回主模型修补（1/1 轮）`)
      }
    })
    return
  }

  if (guardMode === 'smart-guard' && urgentCount > 0) {
    setPendingComposerDraft(buildCrossModelRepairDraft(record))
    toast.warning(`智能护航检出 ${urgentCount} 项 P0/P1，已为你备好修补草稿`)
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
      customAgents.map((item) => ({
        id: item.id,
        name: item.name,
        kind: item.kind,
        commandOrUrl: item.commandOrUrl
      })),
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
      // Catalog load failure falls back to empty model list
    } finally {
      setLoaded(true)
    }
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
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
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

/** 将评审抽屉派发的修补草稿注入主输入框并聚焦，绝不替用户自动发送。 */
export function usePendingComposerDraft(
  setDraft: (value: string) => void,
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
): void {
  const pending = useCocoCodexShellStore((s) => s.pendingComposerDraft)
  const consume = useCocoCodexShellStore((s) => s.consumePendingComposerDraft)
  useEffect(() => {
    if (!pending) {
      return
    }
    setDraft(pending.text)
    consume(pending.id)
    window.requestAnimationFrame(() => textareaRef.current?.focus())
  }, [pending, consume, setDraft, textareaRef])
}
