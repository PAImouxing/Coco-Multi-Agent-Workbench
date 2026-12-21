import type {
  GeminiDesktopControlsSnapshot,
  GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'

export type GeminiDesktopControlsCacheSlice = {
  controls: GeminiDesktopControlsSnapshot | null
  controlsUpdatedAt: number
  controlsProcessId: string | null
}

function getEffectiveControlsPid(prev: GeminiDesktopControlsCacheSlice): string {
  return prev.controls?.processInstanceId?.trim() || prev.controlsProcessId?.trim() || ''
}

function isSameControlsProcessInstance(
  prevPid: string | undefined,
  nextPid: string | undefined
): boolean {
  const a = prevPid?.trim() || ''
  const b = nextPid?.trim() || ''
  return Boolean(a && b && a === b)
}

export function applyControlsHealthUpdate(
  prev: GeminiDesktopControlsCacheSlice,
  snapshot: GeminiDesktopStatusSnapshot
): GeminiDesktopControlsCacheSlice & { status: GeminiDesktopStatusSnapshot } {
  const health = snapshot.lastHealth
  const healthCheckedAt = typeof health?.checkedAt === 'number' ? health.checkedAt : 0
  const prevPid = getEffectiveControlsPid(prev)
  const healthPid = health?.processInstanceId?.trim() || ''
  const isFreshHealth = !prev.controls || healthCheckedAt > prev.controlsUpdatedAt
  const instanceChanged = Boolean(isFreshHealth && healthPid && prevPid && healthPid !== prevPid)
  const nextControlsProcessId = (isFreshHealth && healthPid) || prev.controlsProcessId
  if (instanceChanged) {
    return {
      status: snapshot,
      controlsProcessId: nextControlsProcessId,
      controls: null,
      controlsUpdatedAt: 0
    }
  }
  const sameInstance = !healthPid || !prevPid || healthPid === prevPid
  const shouldSyncControls = Boolean(
    sameInstance && prev.controls && health && healthCheckedAt > prev.controlsUpdatedAt
  )
  const nextControls =
    shouldSyncControls && prev.controls && health
      ? {
          ...prev.controls,
          ...(typeof health.deepResearchEnabled === 'boolean'
            ? { deepResearchEnabled: health.deepResearchEnabled }
            : {}),
          ...(health.pageView ? { pageView: health.pageView } : {}),
          ...(health.pageView === 'chat' || health.pageView === 'task'
            ? { uiMode: health.pageView }
            : {}),
          ...(health.detectedModel?.trim() ? { currentModel: health.detectedModel.trim() } : {})
        }
      : prev.controls
  return {
    status: snapshot,
    controlsProcessId: nextControlsProcessId,
    controls: nextControls,
    controlsUpdatedAt: shouldSyncControls ? healthCheckedAt : prev.controlsUpdatedAt
  }
}

export function mergeControlsSnapshot(
  prev: GeminiDesktopControlsSnapshot | null,
  next: GeminiDesktopControlsSnapshot,
  options?: { isFullRefresh?: boolean }
): GeminiDesktopControlsSnapshot {
  if (!prev || !isSameControlsProcessInstance(prev.processInstanceId, next.processInstanceId)) {
    return next
  }
  if (options?.isFullRefresh) {
    return {
      ...next,
      uiMode: next.uiMode ?? prev.uiMode,
      pageView: next.pageView ?? prev.pageView
    }
  }
  return {
    ...next,
    uiMode: next.uiMode ?? prev.uiMode,
    pageView: next.pageView ?? prev.pageView,
    currentModel: next.currentModel || prev.currentModel,
    models: next.models.length > 0 ? next.models : prev.models,
    thinkingLevels: next.thinkingLevels.length > 0 ? next.thinkingLevels : prev.thinkingLevels,
    thinkingLevel: next.thinkingLevel ?? prev.thinkingLevel
  }
}

export function getControlsRefreshStartPatch(
  prev: GeminiDesktopControlsCacheSlice,
  targetPid: string
): Partial<GeminiDesktopControlsCacheSlice> & { loadingControls: true } {
  const prevPid = getEffectiveControlsPid(prev)
  const instanceChanged = Boolean(targetPid && prevPid && targetPid !== prevPid)
  return {
    loadingControls: true,
    ...(instanceChanged
      ? { controls: null, controlsUpdatedAt: 0, controlsProcessId: targetPid }
      : {})
  }
}

export function getStaleControlsResetPatch(
  prev: GeminiDesktopControlsCacheSlice,
  targetPid: string
): Partial<GeminiDesktopControlsCacheSlice> {
  const prevPid = getEffectiveControlsPid(prev)
  const staleOrEmpty =
    Boolean(targetPid && prevPid && targetPid !== prevPid) ||
    !prev.controls ||
    prev.controls.models.length === 0
  return staleOrEmpty ? { controls: null, controlsUpdatedAt: 0 } : {}
}
