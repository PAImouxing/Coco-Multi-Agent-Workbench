import { describe, expect, it } from 'vitest'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import {
  getFeatureTipsAppOpenDecision,
  type FeatureTipSettings
} from '../../components/feature-tips/feature-tip-startup-gate'
import {
  COCO_SUPPRESSED_UPSTREAM_POPUP_SURFACES,
  shouldAllowUpstreamAutoPopups
} from './coco-upstream-popup-policy'

const completedOnboarding: OnboardingState = {
  flowVersion: 2,
  closedAt: 1_700_000_000_000,
  outcome: 'completed',
  lastCompletedStep: 5,
  checklist: {
    addedRepo: true,
    choseAgent: true,
    ranFirstAgent: true,
    ranSecondAgentOnSameTask: false,
    triedCmdJ: false,
    shapedSidebar: false,
    reviewedDiff: false,
    openedPr: false,
    addedFolder: false,
    openedFile: false,
    ranAgentOnFile: false,
    dismissed: false
  }
}

describe('coco-upstream-popup-policy', () => {
  it('suppresses all upstream auto-popups when Coco shell is active', () => {
    expect(shouldAllowUpstreamAutoPopups(true)).toBe(false)
    expect(shouldAllowUpstreamAutoPopups(false)).toBe(true)
    expect(COCO_SUPPRESSED_UPSTREAM_POPUP_SURFACES).toContain('onboarding-flow')
    expect(COCO_SUPPRESSED_UPSTREAM_POPUP_SURFACES).toContain('feature-tips')
    expect(COCO_SUPPRESSED_UPSTREAM_POPUP_SURFACES).toContain('agent-hook-consent-card')
    expect(COCO_SUPPRESSED_UPSTREAM_POPUP_SURFACES).toContain('skill-freshness-nudge')
  })

  it('forces getFeatureTipsAppOpenDecision to skip when Coco upstream popup suppression is active', () => {
    const baseArgs = {
      activeModal: 'none',
      cliInstalled: false,
      hasBot: false,
      featureTipsSeenIds: [],
      featureInteractions: {},
      chatUiLaunchTipVariant: 'chat-ui-off' as const,
      onboarding: completedOnboarding,
      persistedUIReady: true,
      promptedThisSession: false,
      settings: {
        botsEnabled: true
      } satisfies FeatureTipSettings,
      suppressedByOnboardingThisSession: false,
      webClient: false,
      botsEnabled: true
    }

    // Legacy shell would open an upstream feature tip automatically
    expect(getFeatureTipsAppOpenDecision(baseArgs).kind).toBe('open')
    // Coco shell allowlist gate must suppress every automatic feature tip
    expect(
      getFeatureTipsAppOpenDecision({
        ...baseArgs,
        suppressUpstreamAutoPopups: true
      })
    ).toEqual({ kind: 'skip' })
  })
})
