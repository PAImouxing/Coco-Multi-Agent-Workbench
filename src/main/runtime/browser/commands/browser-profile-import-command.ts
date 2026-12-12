import { browserCookieImportFailure } from '../../../../shared/browser/cookies/browser-cookie-import-failure-copy'
import type { BrowserProfileImportFromBrowserResult } from '../../../../shared/browser/runtime/runtime-browser-contracts'
import { browserSessionRegistry } from '../../../browser/sessions/profiles/browser-session-registry'

export async function runBrowserProfileImportFromBrowser(
  params: {
    profileId: string
    browserFamily: string
    browserProfile?: string
    customSourceId?: string
    supportsPartitionSkippedCookies?: true
  },
  executorRuntimeId: string
): Promise<BrowserProfileImportFromBrowserResult> {
  const profile = browserSessionRegistry.getProfile(params.profileId)
  if (!profile) {
    return browserCookieImportFailure('profileNotFound')
  }
  if (
    params.browserProfile &&
    (/[/\\]/.test(params.browserProfile) || params.browserProfile.includes('..'))
  ) {
    return browserCookieImportFailure('invalidBrowserProfile')
  }

  const [det, imp] = await Promise.all([
    import('../../../browser/cookies/sources/browser-cookie-detection'),
    import('../../../browser/cookies/browser-cookie-import')
  ])
  const browsers = await det.detectInstalledBrowsers()
  let browser = params.customSourceId
    ? browsers.find((candidate) => candidate.sourceId === params.customSourceId)
    : browsers.find((candidate) => !candidate.sourceId && candidate.family === params.browserFamily)
  if (!browser) {
    return browserCookieImportFailure('browserNotFound')
  }

  if (params.browserProfile && params.browserProfile !== browser.selectedProfile) {
    const reselected = await det.selectBrowserProfile(browser, params.browserProfile)
    if (!reselected) {
      return browserCookieImportFailure('browserProfileDatabaseMissing', {
        profile: params.browserProfile
      })
    }
    browser = reselected
  }

  const result = await imp.importCookiesFromBrowser(browser, profile.partition, {
    canReportPartitionSkippedCookies: params.supportsPartitionSkippedCookies === true
  })
  if (!result.ok) {
    return result
  }

  const matchedProfileName =
    browser.profiles.find((candidate) => candidate.directory === browser.selectedProfile)?.name ??
    browser.selectedProfile
  browserSessionRegistry.updateProfileSource(params.profileId, {
    browserFamily: browser.family,
    profileName: browser.sourceId ? `${browser.label} · ${matchedProfileName}` : matchedProfileName,
    importedAt: Date.now()
  })
  return { ...result, profileId: params.profileId, executorRuntimeId }
}
