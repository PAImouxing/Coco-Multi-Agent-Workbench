import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PluginManifest } from '../../../shared/plugins/manifest/plugin-manifest'
import {
  checkWindowsPluginManifest,
  checkWindowsPluginSourceCode,
  formatWindowsIncompatiblePluginError
} from '../../../shared/plugins/platform/plugin-windows-compatibility'

const WINDOWS_COMPAT_SOURCE_SCAN_MAX_BYTES = 128 * 1024

export async function checkWindowsCompatibilityForTree(
  rootDir: string,
  manifest: PluginManifest
): Promise<string | null> {
  const manifestCheck = checkWindowsPluginManifest(manifest)
  if (!manifestCheck.compatible) {
    return formatWindowsIncompatiblePluginError(manifestCheck.reason)
  }
  if (manifest.main) {
    const entryPath = join(rootDir, manifest.main)
    try {
      const content = (await readFile(entryPath, 'utf8')).slice(
        0,
        WINDOWS_COMPAT_SOURCE_SCAN_MAX_BYTES
      )
      const sourceCheck = checkWindowsPluginSourceCode(content)
      if (!sourceCheck.compatible) {
        return formatWindowsIncompatiblePluginError(sourceCheck.reason)
      }
    } catch {
      // 入口文件不存在等结构错误由后续 validatePluginInstallTree 统一报错。
    }
  }
  return null
}
