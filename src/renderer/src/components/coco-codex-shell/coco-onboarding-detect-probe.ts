import { isStructuredChatCapableAgent } from './coco-agent-capability-routing'
import {
  buildBuiltinCocoAgentEntry,
  describeBuiltinCocoAgentProtocol,
  type CocoBuiltinAgentId
} from './coco-agent-catalog'
import type { OnboardingCatalogRow } from './CocoOnboardingDetectBody'

export const GEMINI_DESKTOP_DETECT_TIMEOUT_MS = 4000
export const CLI_DETECT_TIMEOUT_MS = 6000

export type GeminiDesktopProbeStatus = 'idle' | 'pending' | 'installed' | 'not-installed' | 'failed'

export function hasGeminiDesktopDetector(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.api?.geminiDesktop?.detectInstalled === 'function'
  )
}

export function racePromiseWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<{ timedOut: true } | { timedOut: false; value: T } | { timedOut: false; failed: true }> {
  return new Promise((resolve) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true
        resolve({ timedOut: true })
      }
    }, timeoutMs)
    promise.then(
      (value) => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          resolve({ timedOut: false, value })
        }
      },
      () => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          resolve({ timedOut: false, failed: true })
        }
      }
    )
  })
}

export function probeGeminiDesktopInstalled(): Promise<GeminiDesktopProbeStatus> {
  if (!hasGeminiDesktopDetector()) {
    return Promise.resolve('not-installed')
  }
  const detect = window.api?.geminiDesktop?.detectInstalled
  if (!detect) {
    return Promise.resolve('not-installed')
  }
  return racePromiseWithTimeout(detect(), GEMINI_DESKTOP_DETECT_TIMEOUT_MS).then((outcome) => {
    if (outcome.timedOut || 'failed' in outcome) {
      return 'failed'
    }
    return outcome.value?.installed ? 'installed' : 'not-installed'
  })
}

export function buildOnboardingCatalogRows(params: {
  supportedIds: readonly CocoBuiltinAgentId[]
  detectedIds: readonly string[] | null
  addedBuiltinAgentIds: readonly string[]
  disabledTuiAgents?: readonly string[] | null
}): {
  installedRows: OnboardingCatalogRow[]
  uninstalledRows: OnboardingCatalogRow[]
} {
  const installedSet = new Set<string>(params.detectedIds ?? [])
  const addedSet = new Set<string>(params.addedBuiltinAgentIds)
  const disabledSet = new Set<string>(params.disabledTuiAgents ?? [])
  const installedRows: OnboardingCatalogRow[] = []
  const uninstalledRows: OnboardingCatalogRow[] = []

  for (const id of params.supportedIds) {
    const entry = buildBuiltinCocoAgentEntry(id)
    const alreadyAdded = addedSet.has(id)
    const disabled = disabledSet.has(id)
    const row: OnboardingCatalogRow = {
      id,
      entry,
      protocol: describeBuiltinCocoAgentProtocol(id, isStructuredChatCapableAgent(id)),
      installed: installedSet.has(id),
      alreadyAdded,
      disabled,
      alreadyVisible: alreadyAdded && !disabled
    }
    if (row.installed) {
      installedRows.push(row)
    } else {
      uninstalledRows.push(row)
    }
  }

  return { installedRows, uninstalledRows }
}
