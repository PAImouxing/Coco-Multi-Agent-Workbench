import type {
  StructuredAgentConnectionPath,
  StructuredAgentTimingSample,
  StructuredAgentTimingSummary
} from './structured-agent-timing-diagnostics-types'

function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) {
    return null
  }
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index] ?? null
}

export function summarizeStructuredAgentTimingSamples(
  filtered: readonly StructuredAgentTimingSample[]
): StructuredAgentTimingSummary {
  const clickToPrepareValues: number[] = []
  const prepareValues: number[] = []
  const connectValues: number[] = []
  const handshakeValues: number[] = []
  const firstDeltaValues: number[] = []
  const firstPaintValues: number[] = []
  const clickToFirstPaintValues: number[] = []
  const byPath: Record<StructuredAgentConnectionPath, number> = {
    relay_reattach: 0,
    relay_spawn: 0,
    standby_hit: 0,
    direct_spawn: 0
  }

  for (const sample of filtered) {
    if (sample.stage === 'prepare_done') {
      if (sample.prepareMs !== undefined) {
        prepareValues.push(sample.prepareMs)
      }
      if (sample.sinceClickMs !== undefined) {
        clickToPrepareValues.push(sample.sinceClickMs)
      }
    } else if (sample.stage === 'connect_done') {
      if (sample.connectMs !== undefined) {
        connectValues.push(sample.connectMs)
      }
      if (sample.path) {
        byPath[sample.path] += 1
      }
    } else if (sample.stage === 'handshake_done') {
      if (sample.handshakeTotalMs !== undefined) {
        handshakeValues.push(sample.handshakeTotalMs)
      }
    } else if (sample.stage === 'first_text_delta') {
      if (sample.sinceDispatchMs !== undefined) {
        firstDeltaValues.push(sample.sinceDispatchMs)
      }
    } else if (sample.stage === 'first_paint') {
      if (sample.sinceDispatchMs !== undefined) {
        firstPaintValues.push(sample.sinceDispatchMs)
      }
      if (sample.sinceClickMs !== undefined) {
        clickToFirstPaintValues.push(sample.sinceClickMs)
      }
    }
  }

  return {
    count: filtered.length,
    clickToPrepareMsP50: percentile(clickToPrepareValues, 50),
    clickToPrepareMsP95: percentile(clickToPrepareValues, 95),
    prepareMsP50: percentile(prepareValues, 50),
    prepareMsP95: percentile(prepareValues, 95),
    connectMsP50: percentile(connectValues, 50),
    connectMsP95: percentile(connectValues, 95),
    handshakeMsP50: percentile(handshakeValues, 50),
    handshakeMsP95: percentile(handshakeValues, 95),
    firstDeltaMsP50: percentile(firstDeltaValues, 50),
    firstDeltaMsP95: percentile(firstDeltaValues, 95),
    firstPaintMsP50: percentile(firstPaintValues, 50),
    firstPaintMsP95: percentile(firstPaintValues, 95),
    clickToFirstPaintMsP50: percentile(clickToFirstPaintValues, 50),
    clickToFirstPaintMsP95: percentile(clickToFirstPaintValues, 95),
    byPath
  }
}
