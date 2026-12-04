import type { PluginManifest } from '../manifest/plugin-manifest'

export type WindowsPluginCompatibilityResult =
  | { compatible: true }
  | { compatible: false; reason: string }

/**
 * 明确声明支持 Windows 的特征（例如 "Windows (nvm-windows)"、"macOS, Linux and Windows"）。
 * 注意：需先排除 "Windows show ... n/a" / "not supported on Windows" 这类否定表述。
 */
const WINDOWS_UNSUPPORTED_EXPLICIT_RE =
  /\b(?:not\s+supported\s+on\s+windows|unsupported\s+on\s+windows|no\s+windows\s+support|windows\s+(?:is\s+)?not\s+supported|windows\s+show[s]?\s+[^.!?\n]*\bn\/a\b|doesn'?t\s+work\s+on\s+windows|does\s+not\s+work\s+on\s+windows)\b|不支持\s*windows|暂不支持\s*windows/i

const WINDOWS_SUPPORTED_EXPLICIT_RE =
  /\b(?:windows|win32|nvm-windows|powershell|wsl|cross[- ]platform)\b|支持\s*windows|全平台|跨平台/i

/**
 * 明确限定仅支持 macOS / Linux 等非 Windows 系统的特征。
 * 刻意避免匹配仅作为主题配色名的词（如 Raycast theme），只匹配明确的平台限定语。
 */
const NON_WINDOWS_ONLY_METADATA_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\b(?:macos|mac\s*os|osx|os\s*x|darwin)\s*(?:-|\s+)?only\b/i, label: '仅支持 macOS' },
  { pattern: /\bonly\s+(?:for|on)\s+(?:macos|mac\s*os|mac|osx|darwin)\b/i, label: '仅支持 macOS' },
  { pattern: /\blocal\s+macos\b/i, label: '仅支持 macOS' },
  { pattern: /\bunofficial\s+macos\s+plugin\b/i, label: '仅支持 macOS' },
  { pattern: /\bmacos\s+interface\s+tweaks\b/i, label: '仅支持 macOS' },
  { pattern: /\bmacos\s+system\s+sleep\b/i, label: '仅支持 macOS' },
  { pattern: /\bfor\s+orca\s+on\s+macos\b/i, label: '仅支持 macOS' },
  { pattern: /\bblurred\s+on\s+macos\b/i, label: '仅支持 macOS' },
  { pattern: /\borca\.app\b/i, label: '仅支持 macOS (Orca.app)' },
  { pattern: /\b(?:your\s+macbook|your\s+mac|same\s+mac)\b/i, label: '仅支持 macOS' },
  { pattern: /\bmacos\s+(?:and|or)\s+linux\b/i, label: '仅支持 macOS / Linux' },
  { pattern: /\blinux\s+(?:and|or)\s+macos\b/i, label: '仅支持 macOS / Linux' },
  { pattern: /\b(?:linux)\s*(?:-|\s+)?only\b/i, label: '仅支持 Linux' },
  { pattern: /\bonly\s+(?:for|on)\s+linux\b/i, label: '仅支持 Linux' },
  { pattern: /\bsystemd-inhibit\b/i, label: '依赖 Linux systemd' },
  { pattern: /\bapplescript\b|\bosascript\b/i, label: '依赖 macOS AppleScript' },
  {
    pattern: /macos\s*原生|仅限\s*macos|仅支持\s*macos|仅限\s*mac\b|仅支持\s*linux/i,
    label: '仅支持 macOS / Linux'
  },
  // 句尾独立标注 "Local, no network. macOS."
  { pattern: /(?:^|[.!?]\s+)macos\.?\s*$/i, label: '仅支持 macOS' }
]

/**
 * 脚本源码中仅限 macOS / Linux 的系统调用特征；
 * 若同一脚本中未出现任何 win32 / Windows 分支兼容逻辑，则判定为不适配 Windows。
 */
const NON_WINDOWS_ONLY_SOURCE_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\bosascript\b/, label: '调用 macOS osascript' },
  { pattern: /\bpbcopy\b|\bpbpaste\b/, label: '调用 macOS pbcopy/pbpaste' },
  { pattern: /\blaunchctl\b/, label: '调用 macOS launchctl' },
  { pattern: /\bsystemd-inhibit\b/, label: '调用 Linux systemd-inhibit' },
  { pattern: /\bopen\s+-a\s+['"]?[A-Za-z]/, label: '调用 macOS open -a' },
  {
    pattern: /\/Applications\/[A-Za-z0-9._ -]+\.app/,
    label: '硬编码 macOS /Applications/*.app 路径'
  }
]

const WINDOWS_SOURCE_FALLBACK_RE = /['"]win32['"]|\bprocess\.platform\b|\bpowershell\b|\bcmd\.exe\b/

export const PLUGIN_WINDOWS_INCOMPATIBLE_ERROR_PREFIX = 'plugin is not compatible with Windows'

/**
 * 校验插件元数据（目录条目或 orca-plugin.json）是否适配 Windows。
 */
export function checkWindowsPluginMetadata(input: {
  pluginKey?: string
  name?: string
  description?: string
}): WindowsPluginCompatibilityResult {
  const combined = [input.name, input.description].filter(Boolean).join('\n')
  if (!combined.trim()) {
    return { compatible: true }
  }
  if (WINDOWS_UNSUPPORTED_EXPLICIT_RE.test(combined)) {
    return { compatible: false, reason: '明确声明不支持 Windows' }
  }
  if (WINDOWS_SUPPORTED_EXPLICIT_RE.test(combined)) {
    return { compatible: true }
  }
  for (const { pattern, label } of NON_WINDOWS_ONLY_METADATA_PATTERNS) {
    if (pattern.test(combined)) {
      return { compatible: false, reason: label }
    }
  }
  return { compatible: true }
}

export function isWindowsCompatiblePluginMetadata(input: {
  pluginKey?: string
  name?: string
  description?: string
}): boolean {
  return checkWindowsPluginMetadata(input).compatible
}

/**
 * 校验插件 manifest 是否适配 Windows。
 */
export function checkWindowsPluginManifest(
  manifest: Pick<PluginManifest, 'id' | 'name' | 'description'>
): WindowsPluginCompatibilityResult {
  return checkWindowsPluginMetadata({
    pluginKey: manifest.id,
    name: manifest.name,
    description: manifest.description
  })
}

/**
 * 轻量静态扫描插件入口脚本源码，拦截仅硬编码调用 macOS / Linux 系统命令且无 Windows 分支的插件。
 */
export function checkWindowsPluginSourceCode(sourceCode: string): WindowsPluginCompatibilityResult {
  if (!sourceCode.trim()) {
    return { compatible: true }
  }
  if (WINDOWS_SOURCE_FALLBACK_RE.test(sourceCode)) {
    return { compatible: true }
  }
  for (const { pattern, label } of NON_WINDOWS_ONLY_SOURCE_PATTERNS) {
    if (pattern.test(sourceCode)) {
      return { compatible: false, reason: label }
    }
  }
  return { compatible: true }
}

export function formatWindowsIncompatiblePluginError(reason: string): string {
  return `${PLUGIN_WINDOWS_INCOMPATIBLE_ERROR_PREFIX}: ${reason}`
}
