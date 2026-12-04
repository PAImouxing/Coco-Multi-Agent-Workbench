import {
  normalizeCustomBrowserUserDataDirs,
  type CustomBrowserUserDataDir
} from '../../../../shared/browser/profiles/custom-browser-user-data-dir'

let configuredCustomBrowserUserDataDirs: CustomBrowserUserDataDir[] = []

export function setCustomBrowserUserDataDirs(
  dirs: readonly CustomBrowserUserDataDir[] | undefined | null
): void {
  configuredCustomBrowserUserDataDirs = normalizeCustomBrowserUserDataDirs(dirs)
}

export function getCustomBrowserUserDataDirs(): readonly CustomBrowserUserDataDir[] {
  return configuredCustomBrowserUserDataDirs
}
