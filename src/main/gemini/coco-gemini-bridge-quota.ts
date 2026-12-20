import {
  GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS,
  GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
  GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT,
  GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT,
  GEMINI_DESKTOP_BRIDGE_WINDOW_MS,
  type GeminiDesktopQuotaSnapshot
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { ONE_DAY_MS, ONE_HOUR_MS, pruneBridgeTimestamps } from './coco-gemini-bridge-state-schema'

export const FALLBACK_BRIDGE_QUOTA = {
  hourlyUsed: 0,
  hourlyLimit: GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT,
  dailyUsed: 0,
  dailyLimit: GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
  windowUsed: 0,
  windowLimit: GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT,
  windowCooldownRemainingMs: 0,
  cooldownRemainingMs: 0
} as const

export function buildBridgeQuotaSnapshot(
  sendTimestamps: readonly number[],
  now: number,
  inFlight: boolean
): GeminiDesktopQuotaSnapshot {
  const dailyList = pruneBridgeTimestamps(sendTimestamps, now)
  const hourCutoff = now - ONE_HOUR_MS
  const hourlyList = dailyList.filter((ts) => ts > hourCutoff)
  const fiveMinCutoff = now - GEMINI_DESKTOP_BRIDGE_WINDOW_MS
  const fiveMinList = dailyList.filter((ts) => ts > fiveMinCutoff)
  const lastSendAt = dailyList.at(-1)
  const debounceEnd = lastSendAt ? lastSendAt + GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS : 0
  const debounceRemainingMs = Math.max(0, debounceEnd - now)
  const windowEnd =
    fiveMinList.length >= GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT
      ? fiveMinList[0] + GEMINI_DESKTOP_BRIDGE_WINDOW_MS
      : 0
  const windowCooldownRemainingMs = Math.max(0, windowEnd - now)
  const cooldownRemainingMs = Math.max(debounceRemainingMs, windowCooldownRemainingMs)
  let nextAvailableAt: number | undefined
  if (dailyList.length >= GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT) {
    nextAvailableAt = dailyList[0] + ONE_DAY_MS
  } else if (hourlyList.length >= GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT) {
    nextAvailableAt = hourlyList[0] + ONE_HOUR_MS
  } else if (windowCooldownRemainingMs > 0) {
    nextAvailableAt = windowEnd
  } else if (debounceRemainingMs > 0) {
    nextAvailableAt = debounceEnd
  }
  return {
    hourlyUsed: hourlyList.length,
    hourlyLimit: GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT,
    dailyUsed: dailyList.length,
    dailyLimit: GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
    windowUsed: fiveMinList.length,
    windowLimit: GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT,
    windowCooldownRemainingMs,
    cooldownRemainingMs,
    ...(nextAvailableAt ? { nextAvailableAt } : {}),
    inFlight
  }
}
