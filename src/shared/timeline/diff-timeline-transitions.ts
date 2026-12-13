import type {
  TimelineArc,
  TimelineGraph,
  TimelineNode,
  TimelineTransitionPlan
} from './timeline-types'

function findLastTrunkNodeId(nodes: readonly TimelineNode[]): string | null {
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    if (nodes[i].track !== 'sub') {
      return nodes[i].id
    }
  }
  return null
}

function isArcInFlight(arc: TimelineArc): boolean {
  return arc.progress === 'opening' || arc.kind === 'pending'
}

export function diffTimelineTransitions(
  prev: TimelineGraph | null,
  next: TimelineGraph
): TimelineTransitionPlan {
  const commanderTargetNodeId = findLastTrunkNodeId(next.nodes)

  if (prev === null) {
    return {
      isInitialHydration: true,
      addedNodeIds: [],
      addedTrunkNodeIds: [],
      openedArcIds: [],
      completedArcIds: [],
      addedInstantArcIds: [],
      commanderTargetNodeId,
      commanderLeadLineTrunkNodeId: null
    }
  }

  const prevNodeIds = new Set(prev.nodes.map((node) => node.id))
  const addedNodeIds: string[] = []
  const addedTrunkNodeIds: string[] = []

  for (const node of next.nodes) {
    if (!prevNodeIds.has(node.id)) {
      addedNodeIds.push(node.id)
      if (node.track === 'trunk') {
        addedTrunkNodeIds.push(node.id)
      }
    }
  }

  const prevArcById = new Map(prev.arcs.map((arc) => [arc.id, arc]))
  const openedArcIds: string[] = []
  const completedArcIds: string[] = []
  const addedInstantArcIds: string[] = []

  for (const arc of next.arcs) {
    const previousArc = prevArcById.get(arc.id)
    if (!previousArc) {
      if (isArcInFlight(arc)) {
        openedArcIds.push(arc.id)
      } else {
        addedInstantArcIds.push(arc.id)
      }
      continue
    }

    if (isArcInFlight(previousArc) && !isArcInFlight(arc)) {
      completedArcIds.push(arc.id)
    }
  }

  const prevCommanderTargetNodeId = findLastTrunkNodeId(prev.nodes)
  let commanderLeadLineTrunkNodeId: string | null = null
  if (addedTrunkNodeIds.length > 0) {
    commanderLeadLineTrunkNodeId = addedTrunkNodeIds.at(-1) ?? null
  } else if (
    commanderTargetNodeId !== null &&
    commanderTargetNodeId !== prevCommanderTargetNodeId
  ) {
    commanderLeadLineTrunkNodeId = commanderTargetNodeId
  }

  return {
    isInitialHydration: false,
    addedNodeIds,
    addedTrunkNodeIds,
    openedArcIds,
    completedArcIds,
    addedInstantArcIds,
    commanderTargetNodeId,
    commanderLeadLineTrunkNodeId
  }
}
