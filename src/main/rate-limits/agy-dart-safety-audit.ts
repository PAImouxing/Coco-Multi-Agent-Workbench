import { readFile } from 'node:fs/promises'
import { pathExists } from '../storage/coco-async-file-io'
import type { ContextDiagnosticsSafety } from '../../shared/agent-usage/rate-limits/context-diagnostics-types'

type SafetyBucket = {
  precheckCalls?: number
  heavyCalls?: number
  heavyTriggeredFalse?: number
  heavyCharsTotal?: number
  heavyDurationMs?: number
  streamMain?: number
  streamPrecheck?: number
  streamHeavy?: number
  reasons?: Record<string, number>
}

type SafetyAuditStateFile = {
  buckets?: Record<string, SafetyBucket>
  recentHeavyEvents?: { ts?: number }[]
}

export async function readSafetyAudit(
  statePath: string,
  nowMs: number,
  windowHours: number,
  precheckLimit: number
): Promise<ContextDiagnosticsSafety | null> {
  if (!(await pathExists(statePath))) {
    return null
  }
  try {
    const parsed: SafetyAuditStateFile = JSON.parse(await readFile(statePath, 'utf8'))
    const minBucket = Math.floor((nowMs - windowHours * 3600 * 1000) / 60_000)
    let precheckCalls = 0
    let heavyCalls = 0
    let heavyFalse = 0
    let heavyCharsTotal = 0
    let heavyDurationMs = 0
    let streamMain = 0
    let streamBg = 0
    const reasonTotals = new Map<string, number>()

    for (const [key, bucket] of Object.entries(parsed.buckets ?? {})) {
      const minuteId = Number.parseInt(key, 10)
      if (!Number.isFinite(minuteId) || minuteId < minBucket || !bucket) {
        continue
      }
      precheckCalls += bucket.precheckCalls ?? 0
      heavyCalls += bucket.heavyCalls ?? 0
      heavyFalse += bucket.heavyTriggeredFalse ?? 0
      heavyCharsTotal += bucket.heavyCharsTotal ?? 0
      heavyDurationMs += bucket.heavyDurationMs ?? 0
      streamMain += bucket.streamMain ?? 0
      streamBg += (bucket.streamPrecheck ?? 0) + (bucket.streamHeavy ?? 0)
      for (const [reason, count] of Object.entries(bucket.reasons ?? {})) {
        if (typeof count === 'number' && count > 0) {
          reasonTotals.set(reason, (reasonTotals.get(reason) ?? 0) + count)
        }
      }
    }

    const fiveMinAgo = nowMs - 5 * 60 * 1000
    const recentHeavy5mCount = (parsed.recentHeavyEvents ?? []).filter(
      (ev) => typeof ev?.ts === 'number' && ev.ts >= fiveMinAgo
    ).length
    const totalRequests = streamMain + streamBg
    const reasonSum = Array.from(reasonTotals.values()).reduce((sum, n) => sum + n, 0)
    let topReason: ContextDiagnosticsSafety['topReason'] = null
    for (const [name, count] of reasonTotals.entries()) {
      if (!topReason || count > topReason.count) {
        topReason = {
          name,
          count,
          sharePercent: reasonSum > 0 ? Math.round((count / reasonSum) * 1000) / 10 : 0
        }
      }
    }

    return {
      windowHours,
      precheckCalls,
      precheckLimit,
      heavyCalls,
      heavyFalsePositiveRate: heavyCalls > 0 ? Math.round((heavyFalse / heavyCalls) * 100) : 0,
      heavyAvgChars: heavyCalls > 0 ? Math.round(heavyCharsTotal / heavyCalls) : 0,
      heavyDurationMs: Math.round(heavyDurationMs),
      recentHeavy5mCount,
      backgroundSharePercent:
        totalRequests > 0 ? Math.round((streamBg / totalRequests) * 1000) / 10 : 0,
      backgroundRequests: streamBg,
      totalRequests,
      topReason
    }
  } catch {
    return null
  }
}
