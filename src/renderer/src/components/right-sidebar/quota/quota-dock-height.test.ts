import { describe, expect, it } from 'vitest'
import { clampQuotaDockHeight } from './quota-dock-layout'

describe('clampQuotaDockHeight', () => {
  it('clamps dock height within safe min and viewport-aware max bounds', () => {
    expect(clampQuotaDockHeight(40, 900)).toBe(120)
    expect(clampQuotaDockHeight(260, 900)).toBe(260)
    expect(clampQuotaDockHeight(800, 900)).toBe(495)
    expect(clampQuotaDockHeight(800, 1400)).toBe(520)
  })
})
