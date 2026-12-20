import { useReviewActions } from './use-coco-review-actions'
import { useCocoReviewSession } from './use-coco-review-session'
import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '../native-chat/native-chat-view-types'
import {
  selectCrossModelReviewer,
  shouldAutoTriggerCrossModelReview
} from '../../../../shared/pipelines/cross-model-review-rules'
import type {
  CrossModelReviewFocus,
  CrossModelReviewTargetMode
} from '../../../../shared/pipelines/cross-model-review-types'
import {
  buildCrossModelReviewRequest,
  buildReviewChipSummary,
  isGeminiDesktopBridgeReviewBlocked,
  usePipelineReviewerCatalog,
  type CocoReviewChipSummary
} from './coco-cross-review-helpers'
import { useCocoCodexShellStore } from './coco-codex-shell-store'

export type { CocoReviewChipSummary }

export function useCocoCrossModelReview(params: {
  worktreeId?: string
  sessionKey: string
  workDir: string
  authorAgentId: string
  authorModelName?: string
  embeddedBridge: NativeChatEmbeddedBridge | null
}) {
  const { sessionKey, workDir, authorAgentId, authorModelName, embeddedBridge } = params
  const customAgents = useCocoCodexShellStore((s) => s.customAgents)
  const guardMode = useCocoCodexShellStore((s) => s.crossReviewGuardMode)
  const setActiveDrawer = useCocoCodexShellStore((s) => s.setActiveDrawer)

  const catalog = usePipelineReviewerCatalog(customAgents)
  const [targetMode, setTargetMode] = useState<CrossModelReviewTargetMode>('message')
  const [targetPayload, setTargetPayload] = useState<NativeChatCrossModelReviewPayload | null>(null)
  const [customSnippet, setCustomSnippet] = useState('')
  const [preferredReviewerId, setPreferredReviewerId] = useState('')
  const [focus, setFocus] = useState<CrossModelReviewFocus>('code-defects')
  const [includeGitDiff, setIncludeGitDiff] = useState(true)
  const {
    scope,
    turn,
    isHere,
    activeRecord,
    setActiveRecord,
    elapsedSec,
    startError,
    setStartError,
    autoRepairTriggeredId,
    claimAssistantTurn,
    guardModeRef,
    preparing,
    setPreparing,
    repairReply,
    handleUserTurnSent
  } = useCocoReviewSession(params, setTargetPayload, setCustomSnippet)
  const reviewerSelection = useMemo(
    () =>
      selectCrossModelReviewer({
        models: catalog.models,
        authorAgentId,
        authorModelName: targetPayload?.authorModel || authorModelName,
        preferredModelId: preferredReviewerId || undefined
      }),
    [
      catalog.models,
      authorAgentId,
      targetPayload?.authorModel,
      authorModelName,
      preferredReviewerId
    ]
  )
  const selectedId = reviewerSelection.selected?.id
  const { hints } = catalog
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
      if (!isHere()) {
        return null
      }
      if (
        isGeminiDesktopBridgeReviewBlocked({
          authorAgentId,
          sessionId: sessionKey,
          reviewerModelId: overrides?.reviewerModelId ?? selectedId
        })
      ) {
        const msg = '全链路拦截：跨模型评审与自动修补禁止调用「Gemini 桌面端桥接」'
        setStartError(msg)
        toast.info(msg)
        return null
      }
      const origin = turn.current
      const payload = overrides?.payload !== undefined ? overrides.payload : targetPayload
      setPreparing(true)
      setStartError(null)
      try {
        const record = await api.startCrossModelReview({
          baselineId:
            origin && origin.messageId === payload?.messageId ? origin.baselineId : undefined,
          ...buildCrossModelReviewRequest({
            sessionKey,
            workDir,
            targetMode: overrides?.targetMode ?? targetMode,
            payload: overrides?.payload !== undefined ? overrides.payload : targetPayload,
            authorAgentId,
            authorModelName,
            reviewerModelId: overrides?.reviewerModelId ?? selectedId,
            focus,
            includeGitDiff,
            customSnippet,
            triggeredAutomatically: overrides?.triggeredAutomatically,
            customAgents: hints
          })
        })
        if (isHere() && turn.current === origin) {
          setPreparing(false)
          setActiveRecord(record)
        }
        return record
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        if (isHere() && turn.current === origin) {
          setPreparing(false)
          setStartError(message)
          toast.error(message)
        }
        return null
      }
    },
    [
      isHere,
      setPreparing,
      setActiveRecord,
      turn,
      setStartError,
      sessionKey,
      workDir,
      targetMode,
      targetPayload,
      authorAgentId,
      authorModelName,
      selectedId,
      focus,
      includeGitDiff,
      customSnippet,
      hints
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
    [setActiveDrawer, catalog, setStartError]
  )

  const handleAssistantTurnCompleted = useCallback(
    (payload: NativeChatCrossModelReviewPayload) => {
      if (isGeminiDesktopBridgeReviewBlocked({ authorAgentId, sessionId: sessionKey })) {
        return
      }
      const origin = claimAssistantTurn(payload)
      if (!origin) {
        return
      }
      setTargetPayload(payload)
      const selected = selectCrossModelReviewer({
        models: catalog.models,
        authorAgentId,
        authorModelName: payload.authorModel || authorModelName,
        preferredModelId: preferredReviewerId
      })
      if (
        origin.guard === 'manual' ||
        origin.guard !== guardModeRef.current ||
        selected.sameEngineFallback ||
        selected.distinctEngineCount < 2
      ) {
        return
      }
      void window.api.pipelines
        ?.hasWorkspaceGitDiff(workDir, origin.baselineId)
        .then((hasGitDiff) => {
          if (!isHere() || turn.current !== origin || guardModeRef.current !== origin.guard) {
            return
          }
          if (
            shouldAutoTriggerCrossModelReview({
              guardMode: origin.guard,
              isAutoRepairTurn: false,
              distinctEngineCount: selected.distinctEngineCount,
              assistantMarkdown: payload.assistantMarkdown,
              hasGitDiff
            }).shouldTrigger
          ) {
            void startReview({
              targetMode: 'message',
              payload,
              triggeredAutomatically: true,
              reviewerModelId: selected.selected?.id
            })
          }
        })
        .catch(() => {
          if (isHere() && turn.current === origin) {
            setStartError('无法确认本轮范围，请手动复核')
          }
        })
    },
    [
      isHere,
      claimAssistantTurn,
      turn,
      guardModeRef,
      setStartError,
      authorAgentId,
      authorModelName,
      preferredReviewerId,
      catalog.models,
      sessionKey,
      workDir,
      startReview
    ]
  )

  const actions = useReviewActions(activeRecord, scope, isHere)
  const chipSummary = buildReviewChipSummary({
    guardMode,
    catalogLoaded: catalog.loaded,
    distinctEngineCount: reviewerSelection.sameEngineFallback
      ? 0
      : reviewerSelection.distinctEngineCount,
    activeRecord,
    elapsedSec,
    autoRepairTriggeredId
  })
  return {
    guardMode,
    ...actions,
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
    preparing,
    repairReply,
    repairWorking: Boolean(embeddedBridge?.isWorking),
    chipSummary,
    startReview,
    cancelReview,
    openForMessage,
    handleUserTurnSent,
    handleAssistantTurnCompleted,
    refreshCatalog: catalog.refresh
  }
}
