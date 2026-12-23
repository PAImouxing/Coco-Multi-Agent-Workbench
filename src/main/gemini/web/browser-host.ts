import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile, pathExists as defaultPathExists } from '../../storage/coco-async-file-io'
import {
  spawnWindowHelper,
  type VerifyWindowHostBinaryOptions,
  type WindowHelperProcess,
  type WindowHelperSpawnOptions
} from './window-helper'
import { resolveDevRepoRoot } from './window-host-binary'
import {
  GeminiWebWsServer,
  prepareExtensionRuntimeDir,
  type GeminiWebWsServerOptions
} from './ws-server'
import { isPlainRecord } from './ws-protocol'

export type DetectedBrowserKind = 'edge' | 'chrome'
export type DetectedBrowser = { kind: DetectedBrowserKind; executablePath: string }

export type DetectBrowserOptions = {
  env?: Readonly<Record<string, string | undefined>>
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
}

export type BuildBrowserLaunchArgsOptions = {
  profileDir: string
  extensionRuntimeDir: string
  startHidden?: boolean
  initialUrl?: string
  extraArgs?: readonly string[]
}

export type GeminiWebBrowserHostFailureCode =
  | 'browser_not_found'
  | 'window_helper_failed'
  | 'ws_handshake_timeout'

export type ResolveExtensionSourceDirOptions = {
  repoRoot?: string
  startDir?: string
  resourcesPath?: string
  isPackaged?: boolean
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
}

export type LaunchGeminiWebBrowserHostOptions = {
  userDataDir: string
  sourceExtDir?: string
  isPackaged?: boolean
  resourcesPath?: string
  startHidden?: boolean
  initialUrl?: string
  probeOrigins?: readonly string[]
  handshakeTimeoutMs?: number
  env?: Readonly<Record<string, string | undefined>>
  pathExists?: (candidatePath: string) => boolean | Promise<boolean>
  wsServerOptions?: GeminiWebWsServerOptions
  windowHostOptions?: VerifyWindowHostBinaryOptions & {
    parentPid?: number
    spawnImpl?: WindowHelperSpawnOptions['spawnImpl']
  }
  createWsServer?: (options: GeminiWebWsServerOptions) => GeminiWebWsServer
}

export type LaunchGeminiWebBrowserHostResult =
  | {
      ok: true
      browser: DetectedBrowser
      profileDir: string
      extensionRuntimeDir: string
      wsServer: GeminiWebWsServer
      windowHelper: WindowHelperProcess
      sessionId: string
      extensionOrigin: string
      shutdown: () => Promise<void>
    }
  | {
      ok: false
      code: GeminiWebBrowserHostFailureCode
      message: string
      guidance: string
      extensionRuntimeDir?: string
      browser?: DetectedBrowser
    }

function uniqueNonEmpty(items: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of items) {
    const trimmed = item?.trim()
    if (trimmed && !seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase())
      out.push(trimmed)
    }
  }
  return out
}

/**
 * Detects an installed Chromium browser on Windows: Microsoft Edge first, Google Chrome fallback.
 */
export async function detectGeminiWebBrowser(
  options: DetectBrowserOptions = {}
): Promise<DetectedBrowser | null> {
  const env = options.env ?? process.env
  const exists = options.pathExists ?? defaultPathExists
  const pf86 = env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)'
  const pf = env.PROGRAMFILES ?? 'C:\\Program Files'
  const localAppData = env.LOCALAPPDATA

  const edgeCandidates = uniqueNonEmpty([
    join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ])
  for (const candidate of edgeCandidates) {
    if (await exists(candidate)) {
      return { kind: 'edge', executablePath: candidate }
    }
  }

  const chromeCandidates = uniqueNonEmpty([
    join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    localAppData ? join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') : undefined
  ])
  for (const candidate of chromeCandidates) {
    if (await exists(candidate)) {
      return { kind: 'chrome', executablePath: candidate }
    }
  }
  return null
}

export function resolveBrowserProfileDir(userDataDir: string, kind: DetectedBrowserKind): string {
  return join(userDataDir, 'gemini-web', `profile-${kind}`)
}

export async function resolveDefaultExtensionSourceDir(
  repoRootOrOptions?: string | ResolveExtensionSourceDirOptions
): Promise<string> {
  const options: ResolveExtensionSourceDirOptions =
    typeof repoRootOrOptions === 'string'
      ? { repoRoot: repoRootOrOptions }
      : (repoRootOrOptions ?? {})
  const exists = options.pathExists ?? defaultPathExists
  const resourcesPath = options.resourcesPath ?? process.resourcesPath
  const packagedDir = resourcesPath ? join(resourcesPath, 'gemini-web', 'extension') : undefined
  if (options.isPackaged && packagedDir) {
    return packagedDir
  }
  const repoRoot =
    options.repoRoot ??
    (await resolveDevRepoRoot({ startDir: options.startDir, pathExists: exists }))
  const devDir = join(repoRoot, 'resources', 'gemini-web', 'extension')
  for (const dir of [devDir, packagedDir]) {
    if (dir && (await exists(join(dir, 'manifest.json')))) {
      return dir
    }
  }
  return devDir
}

/**
 * Clears Chromium crash-recovery flags in Default/Preferences before launch so no restore bubble appears.
 */
export async function clearCrashRecoveryFlags(
  profileDir: string
): Promise<{ updated: boolean; preferencesPath: string }> {
  const preferencesPath = join(profileDir, 'Default', 'Preferences')
  let raw: string
  try {
    raw = await readFile(preferencesPath, 'utf8')
  } catch {
    return { updated: false, preferencesPath }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { updated: false, preferencesPath }
  }
  if (!isPlainRecord(parsed)) {
    return { updated: false, preferencesPath }
  }

  const profile = isPlainRecord(parsed.profile) ? parsed.profile : {}
  profile.exit_type = 'Normal'
  profile.exited_cleanly = true
  parsed.profile = profile
  await atomicWriteFile(preferencesPath, `${JSON.stringify(parsed, null, 2)}\n`)
  return { updated: true, preferencesPath }
}

export function buildBrowserLaunchArgs(options: BuildBrowserLaunchArgsOptions): string[] {
  const args: string[] = [
    `--user-data-dir=${options.profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-session-crashed-bubble',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    `--disable-extensions-except=${options.extensionRuntimeDir}`,
    `--load-extension=${options.extensionRuntimeDir}`,
    '--window-size=1280,860'
  ]
  if (options.startHidden) {
    args.push('--window-position=-32000,-32000')
  }
  if (options.extraArgs && options.extraArgs.length > 0) {
    args.push(...options.extraArgs)
  }
  args.push(options.initialUrl ?? 'https://gemini.google.com/app')
  return args
}

function buildManualLoadGuidance(kind: DetectedBrowserKind, runtimeDir: string): string {
  const extPage = kind === 'edge' ? 'edge://extensions' : 'chrome://extensions'
  return (
    `未能在超时时间内收到扩展 WebSocket 握手。可能受企业策略或浏览器安全策略限制导致 --load-extension 未自动生效。` +
    `请手动排查：1) 在目标浏览器打开 ${extPage} 并开启“开发人员模式”；` +
    `2) 点击“加载解压缩的扩展”，选择目录：${runtimeDir}；` +
    `3) 确认扩展已启用且未被杀毒软件拦截后重试。`
  )
}

export async function launchGeminiWebBrowserHost(
  options: LaunchGeminiWebBrowserHostOptions
): Promise<LaunchGeminiWebBrowserHostResult> {
  const browser = await detectGeminiWebBrowser({ env: options.env, pathExists: options.pathExists })
  if (!browser) {
    return {
      ok: false,
      code: 'browser_not_found',
      message: '未检测到可用的 Microsoft Edge 或 Google Chrome 浏览器',
      guidance: '请先安装 Microsoft Edge（推荐）或 Google Chrome 后再启用 Gemini Web 桥接。'
    }
  }

  const profileDir = resolveBrowserProfileDir(options.userDataDir, browser.kind)
  const extensionRuntimeDir = join(
    options.userDataDir,
    'gemini-web',
    `extension-runtime-${browser.kind}`
  )
  const isPackaged = options.isPackaged ?? options.windowHostOptions?.isPackaged
  const resourcesPath = options.resourcesPath ?? options.windowHostOptions?.resourcesPath
  const sourceExtDir =
    options.sourceExtDir ??
    (await resolveDefaultExtensionSourceDir({
      isPackaged,
      resourcesPath,
      pathExists: options.pathExists
    }))
  const wsServer = options.createWsServer
    ? options.createWsServer(options.wsServerOptions ?? {})
    : new GeminiWebWsServer(options.wsServerOptions)

  const { port, token } = await wsServer.start()
  try {
    await prepareExtensionRuntimeDir(sourceExtDir, extensionRuntimeDir, {
      port,
      token,
      probeOrigins: options.probeOrigins
    })
    await clearCrashRecoveryFlags(profileDir)

    const browserArgs = buildBrowserLaunchArgs({
      profileDir,
      extensionRuntimeDir,
      startHidden: options.startHidden,
      initialUrl: options.initialUrl
    })
    const spawnResult = await spawnWindowHelper({
      ...options.windowHostOptions,
      ...(isPackaged !== undefined ? { isPackaged } : {}),
      ...(resourcesPath !== undefined ? { resourcesPath } : {}),
      browserExe: browser.executablePath,
      browserArgs,
      startHidden: options.startHidden
    })
    if (!spawnResult.ok) {
      await wsServer.close()
      return {
        ok: false,
        code: 'window_helper_failed',
        browser,
        extensionRuntimeDir,
        message: spawnResult.failure.message,
        guidance: spawnResult.failure.guidance
      }
    }

    const helper = spawnResult.helper
    try {
      const auth = await wsServer.waitForAuthenticated(options.handshakeTimeoutMs ?? 15_000)
      return {
        ok: true,
        browser,
        profileDir,
        extensionRuntimeDir,
        wsServer,
        windowHelper: helper,
        sessionId: auth.sessionId,
        extensionOrigin: auth.extensionOrigin,
        shutdown: async () => {
          await helper.shutdown()
          await wsServer.close()
        }
      }
    } catch {
      // Strictly treat WS handshake as readiness; tear down browser process on timeout.
      await helper.shutdown()
      await wsServer.close()
      return {
        ok: false,
        code: 'ws_handshake_timeout',
        browser,
        extensionRuntimeDir,
        message: '独立浏览器已启动，但扩展未在限定时间内完成本机 WebSocket 认证握手',
        guidance: buildManualLoadGuidance(browser.kind, extensionRuntimeDir)
      }
    }
  } catch (err) {
    await wsServer.close()
    throw err
  }
}
