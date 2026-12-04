import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { resolveChromiumCookiesPath } from '../chromium/chromium-cookie-path'
import {
  CHROMIUM_BROWSERS,
  browserRootPath,
  discoverProfiles,
  detectFirefox,
  firefoxProfilesRoot,
  isSafeBrowserProfileDirectory,
  type DetectedBrowser
} from './browser-cookie-source-profiles'
import {
  deriveCustomBrowserDirLabel,
  normalizeCustomBrowserDirPath,
  type CustomBrowserUserDataDir
} from '../../../../shared/browser/profiles/custom-browser-user-data-dir'
import { getCustomBrowserUserDataDirs } from './custom-browser-user-data-dirs-store'

export function detectSafari(): DetectedBrowser | null {
  if (process.platform !== 'darwin') {
    return null
  }
  const home = process.env.HOME ?? ''
  const candidates = [
    join(home, 'Library', 'Cookies', 'Cookies.binarycookies'),
    join(
      home,
      'Library',
      'Containers',
      'com.apple.Safari',
      'Data',
      'Library',
      'Cookies',
      'Cookies.binarycookies'
    )
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return {
        family: 'safari',
        label: 'Safari',
        cookiesPath: candidate,
        profiles: [{ name: 'Default', directory: 'Default' }],
        selectedProfile: 'Default'
      }
    }
  }
  return null
}

/** Accept either a Chromium User Data root or a direct Profile subdirectory inside it. */
export function resolveCustomChromiumUserDataRoot(rawDir: string): string | null {
  const normalized = normalizeCustomBrowserDirPath(rawDir)
  if (!normalized || !existsSync(normalized)) {
    return null
  }
  if (existsSync(join(normalized, 'Local State'))) {
    return normalized
  }
  const parent = dirname(normalized)
  if (parent && parent !== normalized && existsSync(join(parent, 'Local State'))) {
    return parent
  }
  if (resolveChromiumCookiesPath(normalized)) {
    return parent && parent !== normalized ? parent : normalized
  }
  return normalized
}

export function detectCustomChromiumBrowsers(
  customDirs: readonly CustomBrowserUserDataDir[] = getCustomBrowserUserDataDirs()
): DetectedBrowser[] {
  const detected: DetectedBrowser[] = []
  const seenRoots = new Set<string>()
  for (const entry of customDirs) {
    const root = resolveCustomChromiumUserDataRoot(entry.userDataDir)
    if (!root) {
      continue
    }
    const dedupKey = root.toLowerCase()
    if (seenRoots.has(dedupKey)) {
      continue
    }
    seenRoots.add(dedupKey)
    const profiles = discoverProfiles(root)
    const label = entry.label.trim() || deriveCustomBrowserDirLabel(root)
    for (const profile of profiles) {
      const profileDir = join(root, profile.directory)
      const cookiesPath = resolveChromiumCookiesPath(profileDir)
      if (cookiesPath) {
        detected.push({
          family: 'chromium',
          sourceId: entry.id,
          userDataDir: root,
          label,
          keychainService: 'Chrome Safe Storage',
          keychainAccount: 'Chrome',
          cookiesPath,
          profiles,
          selectedProfile: profile.directory
        })
        break
      }
    }
  }
  return detected
}

export function detectInstalledBrowsers(
  customDirs: readonly CustomBrowserUserDataDir[] = getCustomBrowserUserDataDirs()
): DetectedBrowser[] {
  const detected: DetectedBrowser[] = []
  for (const browser of CHROMIUM_BROWSERS) {
    const root = browserRootPath(browser)
    if (!root) {
      continue
    }
    const profiles = discoverProfiles(root)
    for (const profile of profiles) {
      const profileDir = join(root, profile.directory)
      const cookiesPath = resolveChromiumCookiesPath(profileDir)
      if (cookiesPath) {
        detected.push({
          family: browser.family,
          userDataDir: root,
          label: browser.label,
          keychainService: browser.keychainService,
          keychainAccount: browser.keychainAccount,
          cookiesPath,
          profiles,
          selectedProfile: profile.directory
        })
        break
      }
    }
  }

  for (const customBrowser of detectCustomChromiumBrowsers(customDirs)) {
    detected.push(customBrowser)
  }

  const firefox = detectFirefox()
  if (firefox) {
    detected.push(firefox)
  }

  const safari = detectSafari()
  if (safari) {
    detected.push(safari)
  }

  return detected
}

export function selectBrowserProfile(
  browser: DetectedBrowser,
  profileDirectory: string
): DetectedBrowser | null {
  if (!isSafeBrowserProfileDirectory(profileDirectory)) {
    return null
  }
  if (browser.family === 'firefox') {
    const profilesRoot = firefoxProfilesRoot()
    if (!profilesRoot) {
      return null
    }
    const cookiesPath = join(profilesRoot, profileDirectory, 'cookies.sqlite')
    if (!existsSync(cookiesPath)) {
      return null
    }
    return { ...browser, cookiesPath, selectedProfile: profileDirectory }
  }

  const browserDef = CHROMIUM_BROWSERS.find((b) => b.family === browser.family)
  const root = browser.userDataDir ?? (browserDef ? browserRootPath(browserDef) : null)
  if (!root) {
    return null
  }
  const profileDir = join(root, profileDirectory)
  const cookiesPath = resolveChromiumCookiesPath(profileDir)
  if (!cookiesPath) {
    return null
  }
  return {
    ...browser,
    cookiesPath,
    selectedProfile: profileDirectory
  }
}
