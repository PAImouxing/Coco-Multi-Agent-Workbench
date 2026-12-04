import { describe, expect, it } from 'vitest'
import {
  getExperimentalPaneSearchEntries,
  getExperimentalSearchEntry,
  getOptInOnlyExperimentVisibility,
  isExperimentalEphemeralVmsEnabled
} from './experimental-search'

describe('experimental-search (Cloud VM removal)', () => {
  it('excludes Cloud VM from experimental pane search entries while keeping active experiments', () => {
    const entries = getExperimentalPaneSearchEntries(getOptInOnlyExperimentVisibility({}))
    const titles = entries.map((entry) => entry.title)

    expect(titles).not.toContain('Cloud VM')
    expect(titles).toContain('Agent sleep')
    expect(titles).toContain('Card style')
    expect(titles).toContain('App rail')
    expect(titles).toContain('Activity Center')
  })

  it('forces Cloud VM runtime target off even when legacy settings saved experimentalEphemeralVms as true', () => {
    expect(isExperimentalEphemeralVmsEnabled({ experimentalEphemeralVms: true })).toBe(false)
  })

  it('handles null, undefined, and empty settings objects without throwing', () => {
    expect(isExperimentalEphemeralVmsEnabled(null)).toBe(false)
    expect(isExperimentalEphemeralVmsEnabled(undefined)).toBe(false)
    expect(isExperimentalEphemeralVmsEnabled({})).toBe(false)
    expect(() =>
      getExperimentalPaneSearchEntries(getOptInOnlyExperimentVisibility(null))
    ).not.toThrow()
  })

  it('does not expose ephemeralVms key on the experimental search catalog', () => {
    const keys = Object.keys(getExperimentalSearchEntry())

    expect(keys).not.toContain('ephemeralVms')
  })
})
