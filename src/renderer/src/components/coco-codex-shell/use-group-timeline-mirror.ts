import { useCallback, useEffect, useRef, useState } from 'react'
import type { BotGroupTimelineSnapshot } from '@/components/bots/use-bot-group-timeline-snapshot'
import { extractBaselineAnchor } from './coco-team-room-helper'

export function useGroupBaselineAnchor(params: {
  groupId: string | null
  projectDir: string | null
  isolateWithinProject: boolean
  skillId: string | null
  viewTab: string
}): string | null {
  const { groupId, projectDir, isolateWithinProject, skillId, viewTab } = params
  const [scopedAnchor, setScopedAnchor] = useState<{ key: string; value: string | null }>({
    key: '',
    value: null
  })
  const requestKey =
    groupId && skillId ? `${groupId}:${projectDir ?? ''}:${skillId}:${viewTab}` : ''

  useEffect(() => {
    if (!groupId || !skillId) {
      return
    }
    let cancelled = false
    void window.api.skills
      .teamGroupReadMemory({ groupId, projectDir, isolateWithinProject, skillId })
      .then((res) => {
        if (!cancelled) {
          setScopedAnchor({
            key: requestKey,
            value: res.ok && res.initialized ? extractBaselineAnchor(res.baseline) : null
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setScopedAnchor({ key: requestKey, value: null })
        }
      })
    return () => {
      cancelled = true
    }
  }, [groupId, isolateWithinProject, projectDir, requestKey, skillId])

  return requestKey && scopedAnchor.key === requestKey ? scopedAnchor.value : null
}

const EMPTY_SNAPSHOT: BotGroupTimelineSnapshot = {
  messages: [],
  activeOperationIds: new Set<string>()
}
const EMPTY_DURATIONS: ReadonlyMap<string, number> = new Map()

export function useGroupTimelineMirror(activeGroupId: string | null) {
  const [scopedSnapshot, setScopedSnapshot] = useState<{
    groupId: string | null
    snapshot: BotGroupTimelineSnapshot
  }>({ groupId: null, snapshot: EMPTY_SNAPSHOT })
  const [scopedDurations, setScopedDurations] = useState<{
    groupId: string | null
    map: ReadonlyMap<string, number>
  }>({ groupId: null, map: EMPTY_DURATIONS })

  const turnStartTimesRef = useRef<{ groupId: string | null; map: Map<string, number> }>({
    groupId: null,
    map: new Map()
  })
  const chatHostRef = useRef<HTMLDivElement | null>(null)

  const handleTimelineSnapshot = useCallback(
    (snapshot: BotGroupTimelineSnapshot) => {
      setScopedSnapshot({ groupId: activeGroupId, snapshot })
      const now = Date.now()
      if (turnStartTimesRef.current.groupId !== activeGroupId) {
        turnStartTimesRef.current = { groupId: activeGroupId, map: new Map() }
      }
      const startedMap = turnStartTimesRef.current.map
      const completedUpdates: [string, number][] = []

      for (const opId of snapshot.activeOperationIds) {
        if (!startedMap.has(opId)) {
          startedMap.set(opId, now)
        }
      }
      for (const msg of snapshot.messages) {
        for (const turn of msg.turns) {
          const startedAt = startedMap.get(turn.operationId)
          if (
            startedAt !== undefined &&
            !snapshot.activeOperationIds.has(turn.operationId) &&
            (turn.reply !== undefined || turn.answer !== undefined || turn.error || turn.failure)
          ) {
            startedMap.delete(turn.operationId)
            const elapsed = now - startedAt
            if (elapsed >= 0) {
              completedUpdates.push([turn.operationId, elapsed])
            }
          }
        }
      }
      if (completedUpdates.length > 0) {
        setScopedDurations((prev) => {
          const base = prev.groupId === activeGroupId ? prev.map : EMPTY_DURATIONS
          const next = new Map(base)
          for (const [opId, elapsed] of completedUpdates) {
            next.set(opId, elapsed)
          }
          return { groupId: activeGroupId, map: next }
        })
      }
    },
    [activeGroupId]
  )

  const handleJumpToTimelineAnchor = useCallback((anchorId: string, messageId?: string) => {
    const host = chatHostRef.current
    if (!host) {
      return
    }
    const selectors: string[] = []
    if (anchorId) {
      selectors.push(`[data-group-turn="${CSS.escape(anchorId)}"]`)
      selectors.push(`[data-tl-anchor="${CSS.escape(anchorId)}"]`)
    }
    if (messageId) {
      selectors.push(`[data-tl-anchor="${CSS.escape(messageId)}"]`)
    }
    let target: HTMLElement | null = null
    for (const sel of selectors) {
      target = host.querySelector<HTMLElement>(sel)
      if (target) {
        break
      }
    }
    if (!target) {
      return
    }
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    target.classList.remove('coco-tl-anchor-flash')
    void target.offsetWidth
    target.classList.add('coco-tl-anchor-flash')
    window.setTimeout(() => target?.classList.remove('coco-tl-anchor-flash'), 1400)
  }, [])

  return {
    chatHostRef,
    timelineSnapshot:
      scopedSnapshot.groupId === activeGroupId ? scopedSnapshot.snapshot : EMPTY_SNAPSHOT,
    observedTurnDurationsMs:
      scopedDurations.groupId === activeGroupId ? scopedDurations.map : EMPTY_DURATIONS,
    handleTimelineSnapshot,
    handleJumpToTimelineAnchor
  }
}
