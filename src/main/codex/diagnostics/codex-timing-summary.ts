import type {
  CodexConnectionPath,
  CodexTimingSample,
  CodexTimingSummary
} from './codex-timing-diagnostics-types'

function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) {
    return null
  }
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index] ?? null
}

export function summarizeCodexTimingSamples(
  samples: readonly CodexTimingSample[]
): CodexTimingSummary {
  const connectValues: number[] = []
  const threadOpenValues: number[] = []
  const firstDeltaValues: number[] = []
  const firstPaintValues: number[] = []
  const byPath: Record<CodexConnectionPath, number> = {
    relay_reattach: 0,
    relay_spawn: 0,
    standby_hit: 0,
    direct_spawn: 0
  }

  for (const sample of samples) {
    if (sample.stage === 'connect_done') {
      if (sample.connectMs !== undefined) {
        connectValues.push(sample.connectMs)
      }
      if (sample.path) {
        byPath[sample.path] += 1
      }
    } else if (sample.stage === 'thread_ready') {
      if (sample.threadOpenMs !== undefined) {
        threadOpenValues.push(sample.threadOpenMs)
      }
    } else if (sample.stage === 'first_text_delta') {
      if (sample.sinceDispatchMs !== undefined) {
        firstDeltaValues.push(sample.sinceDispatchMs)
      }
    } else if (sample.stage === 'first_paint') {
      const value = sample.sinceClickMs ?? sample.sinceDispatchMs
      if (value !== undefined) {
        firstPaintValues.push(value)
      }
    }
  }

  return {
    count: samples.length,
    connectMsP50: percentile(connectValues, 50),
    connectMsP95: percentile(connectValues, 95),
    threadOpenMsP50: percentile(threadOpenValues, 50),
    threadOpenMsP95: percentile(threadOpenValues, 95),
    firstDeltaMsP50: percentile(firstDeltaValues, 50),
    firstDeltaMsP95: percentile(firstDeltaValues, 95),
    firstPaintMsP50: percentile(firstPaintValues, 50),
    firstPaintMsP95: percentile(firstPaintValues, 95),
    byPath
  }
}
