import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '../native-chat/native-chat-view-types'
import {
  buildCrossModelRepairDraft,
  selectCrossModelReviewer,
  shouldAutoTriggerCrossModelReview
} from '../../../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewFocus,
  CrossModelReviewGuardMode,
  CrossModelReviewRecord,
  CrossModelReviewTargetMode
} from '../../../../shared/pipelines/cross-model-review-types'
import {
  buildCrossModelReviewRequest,
  buildReviewChipSummary,
  dispatchAutoReviewFollowUp,
  formatGuardModeToast,
  usePipelineReviewerCatalog,
  useReviewElapsedSeconds,
  type CocoReviewChipSummary
} from './coco-cross-review-helpers'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export type { CocoReviewChipSummary }

export function useCocoCrossModelReview(params: {
  sessionKey: string
  workDir: string
  authorAgentId: string
  authorModelName?: string
  embeddedBridge: NativeChatEmbeddedBridge | null
}) {
  const { sessionKey, workDir, authorAgentId, authorModelName, embeddedBridge } = params
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const guardMode = useCocoCodexShellStore((s) => s.crossReviewGuardMode)
  const setGuardMode = useCocoCodexShellStore((s) => s.setCrossReviewGuardMode)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)
  const setPendingComposerDraft = useCocoCodexShellStore((s) => s.setPendingComposerDraft)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const setActiveSettingsTab = useCocoCodexShellStore((s) => s.setActiveSettingsTab)

  const catalog = usePipelineReviewerCatalog(customAgents)
  const [targetMode, setTargetMode] = useState<CrossModelReviewTargetMode>('message')
  const [targetPayload, setTargetPayload] = useState<NativeChatCrossModelReviewPayload | null>(null)
  const [customSnippet, setCustomSnippet] = useState('')
  const [preferredReviewerId, setPreferredReviewerId] = useState('')
  const [focus, setFocus] = useState<CrossModelReviewFocus>('code-defects')
  const [includeGitDiff, setIncludeGitDiff] = useState(true)
  const [activeRecord, setActiveRecord] = useState<CrossModelReviewRecord | null>(null)
  const elapsedSec = useReviewElapsedSeconds(activeRecord)
  const [startError, setStartError] = useState<string | null>(null)
  const [autoRepairTriggeredId, setAutoRepairTriggeredId] = useState<string | null>(null)

  const autoRepairRoundsUsedRef = useRef(0)
  const nextTurnIsAutoRepairRef = useRef(false)
  const handledAutoEventIdsRef = useRef<Set<string>>(new Set())
  const bridgeRef = useRef(embeddedBridge)
  bridgeRef.current = embeddedBridge
  const guardModeRef = useRef(guardMode)
  guardModeRef.current = guardMode

  const reviewerSelection = useMemo(
    () =>
      selectCrossModelReviewer({
        models: catalog.models,
        authorAgentId,
        preferredModelId: preferredReviewerId || undefined
      }),
    [catalog.models, authorAgentId, preferredReviewerId]
  )

  useEffect(() => {
    const api = window.api?.pipelines
    if (!api?.listCrossModelReviews) {
      return
    }
    let cancelled = false
    void api.listCrossModelReviews(sessionKey).then((rows) => {
      if (!cancelled) {
        setActiveRecord(rows[0] ?? null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [sessionKey])

  useEffect(() => {
    const api = window.api?.pipelines
    if (!api?.onCrossReviewEvent) {
      return
    }
    return api.onCrossReviewEvent((event) => {
      if (event.record.sessionKey !== sessionKey) {
        return
      }
      setActiveRecord(event.record)
      if (
        event.type !== 'completed' ||
        !event.record.triggeredAutomatically ||
        handledAutoEventIdsRef.current.has(event.record.reviewId)
      ) {
        return
      }
      handledAutoEventIdsRef.current.add(event.record.reviewId)
      dispatchAutoReviewFollowUp({
        guardMode: guardModeRef.current,
        record: event.record,
        bridge: bridgeRef.current,
        autoRepairRoundsUsedRef,
        nextTurnIsAutoRepairRef,
        onAutoRepairTriggered: setAutoRepairTriggeredId,
        setPendingComposerDraft
      })
    })
  }, [sessionKey, setPendingComposerDraft])

  const startReview = useCallback(
    async (overrides?: {
      targetMode?: CrossModelReviewTargetMode
      payload?: NativeChatCrossModelReviewPayload | null
      triggeredAutomatically?: boolean
      reviewerModelId?: string
    }) => {
      const api = window.api?.pipelines
      if (!api?.startCrossModelReview) {
        setStartError('当前环境未加载跨模型评审通道。')
        return null
      }
      setStartError(null)
      try {
        const record = await api.startCrossModelReview(
          buildCrossModelReviewRequest({
            sessionKey,
            workDir,
            targetMode: overrides?.targetMode ?? targetMode,
            payload: overrides?.payload !== undefined ? overrides.payload : targetPayload,
            authorAgentId,
            authorModelName,
            reviewerModelId: overrides?.reviewerModelId ?? reviewerSelection.selected?.id,
            focus,
            includeGitDiff,
            customSnippet,
            triggeredAutomatically: overrides?.triggeredAutomatically,
            customAgents: catalog.hints
          })
        )
        setActiveRecord(record)
        return record
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        if (!overrides?.triggeredAutomatically) {
          setStartError(message)
          toast.error(message)
        }
        return null
      }
    },
    [
      sessionKey,
      workDir,
      targetMode,
      targetPayload,
      authorAgentId,
      authorModelName,
      reviewerSelection.selected?.id,
      focus,
      includeGitDiff,
      customSnippet,
      catalog.hints
    ]
  )

  const cancelReview = useCallback(async () => {
    const api = window.api?.pipelines
    if (!api) {
      return
    }
    await (activeRecord?.status === 'running'
      ? api.cancelCrossModelReview(activeRecord.reviewId)
      : api.cancelCrossModelReviewByScope({ workDir, sessionKey }))
  }, [activeRecord, workDir, sessionKey])

  const openForMessage = useCallback(
    (payload: NativeChatCrossModelReviewPayload) => {
      setTargetMode('message')
      setTargetPayload(payload)
      setStartError(null)
      setActiveDrawer('review')
      void catalog.refresh()
    },
    [setActiveDrawer, catalog]
  )

  const handleUserTurnSent = useCallback(() => {
    autoRepairRoundsUsedRef.current = 0
    nextTurnIsAutoRepairRef.current = false
    void window.api?.pipelines?.cancelCrossModelReviewByScope?.({ workDir, sessionKey })
  }, [workDir, sessionKey])

  const handleAssistantTurnCompleted = useCallback(
    (payload: NativeChatCrossModelReviewPayload) => {
      setTargetPayload(payload)
      const isAutoRepairTurn = nextTurnIsAutoRepairRef.current
      nextTurnIsAutoRepairRef.current = false
      const currentGuard = guardModeRef.current
      if (
        currentGuard === 'manual' ||
        isAutoRepairTurn ||
        reviewerSelection.distinctEngineCount < 2
      ) {
        return
      }
      const api = window.api?.pipelines
      if (!api?.hasWorkspaceGitDiff) {
        return
      }
      void api.hasWorkspaceGitDiff(workDir).then((hasGitDiff) => {
        const decision = shouldAutoTriggerCrossModelReview({
          guardMode: currentGuard,
          isAutoRepairTurn,
          distinctEngineCount: reviewerSelection.distinctEngineCount,
          assistantMarkdown: payload.assistantMarkdown,
          hasGitDiff
        })
        if (decision.shouldTrigger) {
          void startReview({ targetMode: 'message', payload, triggeredAutomatically: true })
        }
      })
    },
    [reviewerSelection.distinctEngineCount, workDir, startReview]
  )

  const applyDraftToComposer = useCallback(() => {
    if (activeRecord) {
      setPendingComposerDraft(buildCrossModelRepairDraft(activeRecord))
      toast.success('已填入主输入框草稿，请核对后发送')
    }
  }, [activeRecord, setPendingComposerDraft])

  const copyReport = useCallback(() => {
    if (activeRecord) {
      void navigator.clipboard?.writeText(buildCrossModelRepairDraft(activeRecord))
      toast.success('已复制结构化跨模型评审报告')
    }
  }, [activeRecord])

  const openModelSettings = useCallback(() => {
    setActiveSection('settings')
    setActiveSettingsTab('agents')
  }, [setActiveSection, setActiveSettingsTab])

  const updateGuardMode = useCallback(
    (mode: CrossModelReviewGuardMode) => {
      setGuardMode(mode)
      toast.success(formatGuardModeToast(mode))
    },
    [setGuardMode]
  )

  const chipSummary = useMemo(
    () =>
      buildReviewChipSummary({
        guardMode,
        catalogLoaded: catalog.loaded,
        distinctEngineCount: reviewerSelection.distinctEngineCount,
        activeRecord,
        elapsedSec,
        autoRepairTriggeredId
      }),
    [
      guardMode,
      catalog.loaded,
      reviewerSelection.distinctEngineCount,
      activeRecord,
      elapsedSec,
      autoRepairTriggeredId
    ]
  )

  return {
    guardMode,
    updateGuardMode,
    targetMode,
    setTargetMode,
    targetPayload,
    customSnippet,
    setCustomSnippet,
    focus,
    setFocus,
    includeGitDiff,
    setIncludeGitDiff,
    reviewerSelection,
    catalogLoaded: catalog.loaded,
    preferredReviewerId,
    setPreferredReviewerId,
    activeRecord,
    elapsedSec,
    startError,
    autoRepairTriggeredId,
    chipSummary,
    startReview,
    cancelReview,
    openForMessage,
    handleUserTurnSent,
    handleAssistantTurnCompleted,
    applyDraftToComposer,
    copyReport,
    openModelSettings,
    refreshCatalog: catalog.refresh
  }
}
