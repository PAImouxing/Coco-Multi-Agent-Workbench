import { describe, expect, it } from 'vitest'
import { pluginHostVersion, UPSTREAM_ORCA_ENGINE_BASELINE } from './plugin-host-version'
import { satisfiesOrcaEngineRange } from '../manifest/plugin-manifest-engine-range'

describe('pluginHostVersion', () => {
  it('lifts Coco 1.0.0 to at least the upstream Orca engine baseline for plugin compatibility', () => {
    const resolved = pluginHostVersion('1.0.0')
    expect(satisfiesOrcaEngineRange(resolved, `>=${UPSTREAM_ORCA_ENGINE_BASELINE}`)).toBe(true)
    expect(satisfiesOrcaEngineRange(resolved, '>=1.4.200')).toBe(true)
  })

  it('preserves newer versions above the baseline', () => {
    expect(pluginHostVersion('9.9.9')).toBe('9.9.9')
  })
})
