import { findStructuredTabById } from './CocoEmbeddedNativeChat'
import { useAppStore } from '@/store/index'
import { useLayoutEffect, useCallback, useEffect, useRef, useState } from 'react'
import type {
  NativeChatCrossModelReviewPayload,
  NativeChatEmbeddedBridge
} from '../native-chat/native-chat-view-types'
import type {
  CrossModelReviewGuardMode,
  CrossModelReviewRecord
} from '../../../../shared/pipelines/cross-model-review-types'
import { dispatchAutoReviewFollowUp, useReviewElapsedSeconds } from './coco-cross-review-helpers'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { recordSessionTaskEvidence } from './coco-task-center-context'
export function useCocoReviewSession(
  params: {
    worktreeId?: string
    sessionKey: string
    workDir: string
    authorAgentId: string
    authorModelName?: string
    embeddedBridge: NativeChatEmbeddedBridge | null
  },
  setTargetPayload: (payload: NativeChatCrossModelReviewPayload | null) => void,
  setCustomSnippet: (value: string) => void
) {
  const { sessionKey, workDir, authorAgentId, embeddedBridge } = params
  const guardMode = useCocoCodexShellStore((s) => s.crossReviewGuardMode)
  const scope = JSON.stringify([params.worktreeId, sessionKey, authorAgentId])
  const currentScope = useRef(scope)
  const turn = useRef<{
    key: string
    baselineId: string
    prompt: string
    messageId?: string
    guard: CrossModelReviewGuardMode
  } | null>(null)
  const isHere = useCallback(() => {
    const state = useCocoCodexShellStore.getState()
    return (
      currentScope.current === scope &&
      state.activeAgentId === authorAgentId &&
      (state.activeSessionId ||
        `new:${useAppStore.getState().activeWorktreeId}:${authorAgentId}`) === sessionKey &&
      (useAppStore.getState().activeWorktreeId ?? undefined) === params.worktreeId
    )
  }, [scope, authorAgentId, params.worktreeId, sessionKey])
  const [activeRecord, setActiveRecord] = useState<CrossModelReviewRecord | null>(null)
  const elapsedSec = useReviewElapsedSeconds(activeRecord)
  const [startError, setStartError] = useState<string | null>(null)
  const [autoRepairTriggeredId, setAutoRepairTriggeredId] = useState<string | null>(null)

  const autoRepairRoundsUsedRef = useRef(0)
  const nextTurnIsAutoRepairRef = useRef(false)
  const lastAutoRepairReviewIdRef = useRef<string | null>(null)
  const activeRecordRef = useRef<CrossModelReviewRecord | null>(null)
  const handledAutoEventIdsRef = useRef<Set<string>>(new Set())
  const bridgeRef = useRef(embeddedBridge)

  const guardModeRef = useRef(guardMode)
  useLayoutEffect(() => {
    bridgeRef.current = embeddedBridge
    guardModeRef.current = guardMode
    activeRecordRef.current = activeRecord
  }, [embeddedBridge, guardMode, activeRecord])

  const [preparing, setPreparing] = useState(false)
  const [repairReply, setRepairReply] = useState(false)
  const resetTurnState = useCallback(() => {
    setActiveRecord(null)
    setTargetPayload(null)
    setAutoRepairTriggeredId(null)
    setRepairReply(false)
    setPreparing(false)
    autoRepairRoundsUsedRef.current = 0
    nextTurnIsAutoRepairRef.current = false
    lastAutoRepairReviewIdRef.current = null
    activeRecordRef.current = null
  }, [setTargetPayload])
  useLayoutEffect(() => {
    currentScope.current = scope
    if (turn.current?.key !== scope) {
      turn.current = null
    }
    setStartError(null)
    setCustomSnippet('')
    resetTurnState()
    handledAutoEventIdsRef.current.clear()
    return () => {
      currentScope.current = ''
    }
  }, [scope, resetTurnState, setCustomSnippet])
  useEffect(() => {
    const api = window.api?.pipelines
    if (!api?.listCrossModelReviews) {
      return
    }
    let cancelled = false
    void api.listCrossModelReviews(sessionKey).then((rows) => {
      if (!cancelled && isHere()) {
        setActiveRecord(
          (old) =>
            old ??
            rows.find((row) => row.authorAgentId === authorAgentId && row.workDir === workDir) ??
            null
        )
      }
    })
    return () => {
      cancelled = true
    }
  }, [sessionKey, isHere, workDir, authorAgentId])

  useEffect(() => {
    const api = window.api?.pipelines
    if (!api?.onCrossReviewEvent) {
      return
    }
    return api.onCrossReviewEvent((event) => {
      const origin = turn.current
      if (
        !isHere() ||
        event.record.sessionKey !== sessionKey ||
        event.record.authorAgentId !== authorAgentId ||
        event.record.workDir !== workDir ||
        (origin && event.record.baselineId && event.record.baselineId !== origin.baselineId)
      ) {
        return
      }
      setActiveRecord(event.record)
      if (
        event.type !== 'completed' ||
        !origin ||
        origin.baselineId !== event.record.baselineId ||
        origin.messageId !== event.record.messageId ||
        origin.guard !== guardModeRef.current ||
        !event.record.triggeredAutomatically ||
        handledAutoEventIdsRef.current.has(event.record.reviewId)
      ) {
        return
      }
      handledAutoEventIdsRef.current.add(event.record.reviewId)
      const store = useCocoCodexShellStore.getState()
      const session = store.recentSessions.find((row) => row.id === sessionKey)
      const bridge = bridgeRef.current
      const id = params.worktreeId
      if (
        store.activeSection !== 'chat' ||
        !id ||
        !session ||
        !bridge ||
        session.worktreeId !== id ||
        session.agentId !== authorAgentId ||
        session.nativeTabId !== bridge.tabId
      ) {
        return
      }
      const tab = findStructuredTabById(
        { [id]: useAppStore.getState().unifiedTabsByWorktree[id] },
        bridge.tabId
      )
      if (!tab || tab.entityId !== bridge.sessionId) {
        return
      }
      dispatchAutoReviewFollowUp({
        guardMode: guardModeRef.current,
        record: event.record,
        bridge,
        autoRepairRoundsUsedRef,
        nextTurnIsAutoRepairRef,
        onAutoRepairTriggered: (reviewId) => {
          setAutoRepairTriggeredId(reviewId)
          lastAutoRepairReviewIdRef.current = reviewId
          recordSessionTaskEvidence({
            worktreeId: id,
            workDir,
            sessionKey,
            sessionTitle: session.title,
            branch: session.branch,
            evidence: {
              id: `repair-submitted:${reviewId}`,
              kind: 'repair',
              title: '修补请求已提交',
              detail: '未收到执行结果，原问题仍保留',
              refId: `F-${reviewId.slice(0, 8)}`,
              summaryLines: [
                `仅收到请求回执 · 关联 R-${reviewId.slice(0, 8)}`,
                '尚无变更或检查结果。',
                '自动修补额度  1 / 1'
              ],
              repairState: 'submitted',
              relatedReviewId: `review:${reviewId}`,
              sourceSessionId: sessionKey
            }
          })
        },
        isCurrent: () => isHere() && turn.current === origin
      })
    })
  }, [sessionKey, isHere, workDir, authorAgentId, params.worktreeId])

  const handleUserTurnSent = useCallback(
    (id: string, baselineId: string, prompt: string) => {
      const key = JSON.stringify([params.worktreeId, id, authorAgentId])
      const existing = turn.current
      // 后台异步回填 beginReviewTurn 基线时仅就地更新 baselineId，不覆盖已到达的回复或取消复核
      if (
        existing &&
        existing.key === key &&
        existing.prompt === prompt &&
        existing.baselineId === 'pending' &&
        baselineId !== 'pending'
      ) {
        turn.current = { ...existing, baselineId }
        return
      }
      turn.current = { key, baselineId, prompt, guard: guardModeRef.current }
      resetTurnState()
      void window.api.pipelines?.cancelCrossModelReviewByScope({ workDir, sessionKey: id })
    },
    [params.worktreeId, authorAgentId, workDir, resetTurnState]
  )

  const claimAssistantTurn = useCallback(
    (payload: NativeChatCrossModelReviewPayload) => {
      const current = turn.current
      if (!current || !isHere() || current.key !== scope) {
        return
      }
      if (nextTurnIsAutoRepairRef.current) {
        nextTurnIsAutoRepairRef.current = false
        setRepairReply(true)
        const repairSession = useCocoCodexShellStore
          .getState()
          .recentSessions.find((row) => row.id === sessionKey)
        const linkedReviewId =
          lastAutoRepairReviewIdRef.current ?? activeRecordRef.current?.reviewId ?? undefined
        lastAutoRepairReviewIdRef.current = null
        recordSessionTaskEvidence({
          worktreeId: params.worktreeId,
          workDir,
          sessionKey,
          sessionTitle: repairSession?.title,
          branch: repairSession?.branch,
          evidence: {
            id: `repair-applied:${payload.messageId || Date.now()}`,
            kind: 'repair',
            title: '已收到修补结果',
            detail: `${authorAgentId} · 已返回修补执行结果`,
            refId: `F-${(payload.messageId || sessionKey).slice(0, 8)}`,
            summaryLines: ['已收到执行回执。', '执行结果与验证记录分开保存，仍需核对检查。'],
            repairState: 'applied',
            relatedReviewId: linkedReviewId ? `review:${linkedReviewId}` : undefined,
            sourceSessionId: sessionKey
          }
        })
        return
      }
      if (current.messageId || payload.userPrompt?.trim() !== current.prompt.trim()) {
        return
      }
      const origin = { ...current, messageId: payload.messageId }
      turn.current = origin
      const chatSession = useCocoCodexShellStore
        .getState()
        .recentSessions.find((row) => row.id === sessionKey)
      const snippet = payload.assistantMarkdown.replace(/\s+/g, ' ').trim().slice(0, 80)
      recordSessionTaskEvidence({
        worktreeId: params.worktreeId,
        workDir,
        sessionKey,
        sessionTitle: chatSession?.title,
        branch: chatSession?.branch,
        captureWorkspaceStamp: false,
        evidence: {
          id: `chat:${payload.messageId || Date.now()}`,
          kind: 'chat',
          title: '主模型已回复',
          detail: `${payload.authorModel || authorAgentId} · ${snippet || '已完成本轮回复'}`,
          refId: `S-${sessionKey.slice(0, 6)} / M-${(payload.messageId || 'turn').slice(0, 6)}`,
          summaryLines: [snippet ? `摘要  ${snippet}` : '仅记录当前项目的单聊只读引用。'],
          sourceSessionId: sessionKey
        }
      })
      return origin
    },
    [isHere, scope, params.worktreeId, workDir, sessionKey, authorAgentId]
  )

  return {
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
  }
}
