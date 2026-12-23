import { ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildBrowserLaunchArgs,
  clearCrashRecoveryFlags,
  detectGeminiWebBrowser,
  launchGeminiWebBrowserHost,
  resolveBrowserProfileDir,
  resolveDefaultExtensionSourceDir
} from './browser-host'
import {
  COCO_WINDOW_HOST_EXE_NAME,
  COCO_WINDOW_HOST_MANIFEST_NAME,
  computeSha256Hex,
  resolveWindowHostBinDir,
  spawnWindowHelper,
  verifyWindowHostBinary
} from './window-helper'

const createdDirs: string[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  createdDirs.push(dir)
  return dir
}

function createFakeChildProcess(): {
  child: ChildProcess
  stdout: PassThrough
  stdinLines: string[]
  isKilled: () => boolean
} {
  const child = new ChildProcess()
  const stdout = new PassThrough()
  const stdin = new PassThrough()
  const stderr = new PassThrough()
  const stdinLines: string[] = []
  let killed = false
  let exitCode: number | null = null
  let buf = ''
  stdin.on('data', (chunk: Buffer | string) => {
    buf += chunk.toString('utf8')
    let idx = buf.indexOf('\n')
    while (idx !== -1) {
      const line = buf.slice(0, idx).trim()
      buf = buf.slice(idx + 1)
      if (line) {
        stdinLines.push(line)
      }
      idx = buf.indexOf('\n')
    }
  })
  Object.defineProperties(child, {
    stdin: { value: stdin, configurable: true },
    stdout: { value: stdout, configurable: true },
    stderr: { value: stderr, configurable: true },
    pid: { value: 9999, configurable: true },
    exitCode: { get: () => exitCode, configurable: true },
    killed: { get: () => killed, configurable: true },
    kill: {
      value: () => {
        killed = true
        exitCode = 0
        child.emit('exit', 0, null)
        return true
      },
      configurable: true
    }
  })
  return { child, stdout, stdinLines, isKilled: () => killed }
}

afterEach(async () => {
  for (const dir of createdDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('window-helper SHA-256 校验与 JSONL 协议', () => {
  it('校验正常通过并拦截被篡改的二进制', async () => {
    const binDir = await makeTempDir('coco-winhost-bin-')
    const exeBytes = Buffer.from('MZ-fake-coco-window-host-v1', 'utf8')
    const hash = computeSha256Hex(exeBytes)
    await writeFile(join(binDir, COCO_WINDOW_HOST_EXE_NAME), exeBytes)
    await writeFile(
      join(binDir, COCO_WINDOW_HOST_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_WINDOW_HOST_EXE_NAME,
        files: { [COCO_WINDOW_HOST_EXE_NAME]: hash }
      }),
      'utf8'
    )

    const okRes = await verifyWindowHostBinary({ platform: 'win32', binDir })
    expect(okRes.ok).toBe(true)
    if (okRes.ok) {
      expect(okRes.verifiedFiles[COCO_WINDOW_HOST_EXE_NAME]).toBe(hash)
    }

    // Tamper binary bytes -> must reject with hash_mismatch.
    await writeFile(join(binDir, COCO_WINDOW_HOST_EXE_NAME), Buffer.from('MZ-tampered', 'utf8'))
    const badRes = await verifyWindowHostBinary({ platform: 'win32', binDir })
    expect(badRes.ok).toBe(false)
    if (!badRes.ok) {
      expect(badRes.status).toBe('hash_mismatch')
      expect(badRes.failedFile).toBe(COCO_WINDOW_HOST_EXE_NAME)
    }
  })

  it('通过 Mock 子进程解析 JSONL 事件并支持 hide/show/status/shutdown', async () => {
    const binDir = await makeTempDir('coco-winhost-run-')
    const exeBytes = Buffer.from('MZ-fake-coco-window-host-run', 'utf8')
    await writeFile(join(binDir, COCO_WINDOW_HOST_EXE_NAME), exeBytes)
    await writeFile(
      join(binDir, COCO_WINDOW_HOST_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_WINDOW_HOST_EXE_NAME,
        files: { [COCO_WINDOW_HOST_EXE_NAME]: computeSha256Hex(exeBytes) }
      }),
      'utf8'
    )

    const fake = createFakeChildProcess()
    let spawnedArgs: readonly string[] = []
    const res = await spawnWindowHelper({
      platform: 'win32',
      binDir,
      parentPid: 1234,
      browserExe: 'C:\\Edge\\msedge.exe',
      browserArgs: ['--window-size=1280,860'],
      startHidden: true,
      spawnImpl: (_cmd, args) => {
        spawnedArgs = args
        return fake.child
      }
    })
    expect(res.ok).toBe(true)
    if (!res.ok) {
      return
    }
    expect(spawnedArgs).toEqual([
      '--parent-pid',
      '1234',
      '--browser-exe',
      'C:\\Edge\\msedge.exe',
      '--start-hidden',
      '--',
      '--window-size=1280,860'
    ])

    const launchedPromise = res.helper.waitForLaunched(1000)
    fake.stdout.write('{"type":"launched","browserPid":5678,"jobAssigned":true}\n')
    expect(await launchedPromise).toEqual({ type: 'launched', browserPid: 5678, jobAssigned: true })

    // Respond to status command.
    const statusPromise = res.helper.status(1000)
    await new Promise((r) => setTimeout(r, 10))
    const sent: { id: string; cmd: string } = JSON.parse(fake.stdinLines[0])
    expect(sent.cmd).toBe('status')
    fake.stdout.write(
      `${JSON.stringify({ type: 'response', id: sent.id, ok: true, hwnd: 42, offscreen: true })}\n`
    )
    expect((await statusPromise).hwnd).toBe(42)

    await res.helper.shutdown(50)
    expect(fake.isKilled()).toBe(true)
  })
})

describe('browser-host 探测、清理、参数构造与超时降级', () => {
  it('优先探测 Edge，缺失时回退 Chrome', async () => {
    const env = { 'PROGRAMFILES(X86)': 'C:\\PF86', PROGRAMFILES: 'C:\\PF' }
    const both = await detectGeminiWebBrowser({
      env,
      pathExists: (p) => p.endsWith('msedge.exe') || p.endsWith('chrome.exe')
    })
    expect(both).toEqual({
      kind: 'edge',
      executablePath: join('C:\\PF86', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    })

    const chromeOnly = await detectGeminiWebBrowser({
      env,
      pathExists: (p) => p.endsWith('chrome.exe')
    })
    expect(chromeOnly).toEqual({
      kind: 'chrome',
      executablePath: join('C:\\PF', 'Google', 'Chrome', 'Application', 'chrome.exe')
    })
  })

  it('清理 Default/Preferences 崩溃恢复标记并构造完整启动参数', async () => {
    const userData = await makeTempDir('coco-userdata-')
    const profileDir = resolveBrowserProfileDir(userData, 'edge')
    await mkdir(join(profileDir, 'Default'), { recursive: true })
    await writeFile(
      join(profileDir, 'Default', 'Preferences'),
      JSON.stringify({ profile: { exit_type: 'Crashed', exited_cleanly: false }, other: 1 }),
      'utf8'
    )

    const cleared = await clearCrashRecoveryFlags(profileDir)
    expect(cleared.updated).toBe(true)
    const prefs: {
      profile: { exit_type: string; exited_cleanly: boolean }
      other: number
    } = JSON.parse(await readFile(cleared.preferencesPath, 'utf8'))
    expect(prefs.profile.exit_type).toBe('Normal')
    expect(prefs.profile.exited_cleanly).toBe(true)
    expect(prefs.other).toBe(1)

    const hiddenArgs = buildBrowserLaunchArgs({
      profileDir,
      extensionRuntimeDir: 'C:\\ext-rt',
      startHidden: true
    })
    expect(hiddenArgs).toContain('--disable-background-timer-throttling')
    expect(hiddenArgs).toContain('--disable-backgrounding-occluded-windows')
    expect(hiddenArgs).toContain('--disable-renderer-backgrounding')
    expect(hiddenArgs).toContain('--load-extension=C:\\ext-rt')
    expect(hiddenArgs).toContain('--disable-extensions-except=C:\\ext-rt')
    expect(hiddenArgs).toContain('--window-size=1280,860')
    expect(hiddenArgs).toContain('--window-position=-32000,-32000')
  })

  it('WS 握手超时时关闭进程并返回结构化中文错误与手动加载引导', async () => {
    const userData = await makeTempDir('coco-host-timeout-')
    const srcExt = await makeTempDir('coco-host-ext-')
    const binDir = await makeTempDir('coco-host-bin-')
    await writeFile(
      join(srcExt, 'manifest.json'),
      JSON.stringify({ manifest_version: 3, name: 'Test', version: '0.1.0' })
    )
    const exeBytes = Buffer.from('MZ-fake-window-host', 'utf8')
    await writeFile(join(binDir, COCO_WINDOW_HOST_EXE_NAME), exeBytes)
    await writeFile(
      join(binDir, COCO_WINDOW_HOST_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_WINDOW_HOST_EXE_NAME,
        files: { [COCO_WINDOW_HOST_EXE_NAME]: computeSha256Hex(exeBytes) }
      })
    )

    const fake = createFakeChildProcess()
    const result = await launchGeminiWebBrowserHost({
      userDataDir: userData,
      sourceExtDir: srcExt,
      startHidden: true,
      handshakeTimeoutMs: 100,
      env: { 'PROGRAMFILES(X86)': 'C:\\PF86', PROGRAMFILES: 'C:\\PF' },
      pathExists: (p) => p.endsWith('msedge.exe'),
      windowHostOptions: { platform: 'win32', binDir, spawnImpl: () => fake.child }
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.code).toBe('ws_handshake_timeout')
      expect(result.message).toContain('WebSocket')
      expect(result.guidance).toContain('edge://extensions')
      expect(result.guidance).toContain('加载解压缩的扩展')
    }
    expect(fake.isKilled()).toBe(true)
  })

  it('打包态与开发态正确解析扩展目录与窗口助手二进制目录', async () => {
    const repoRoot = 'D:\\repo-dev'
    const resourcesPath = 'C:\\Program Files\\Coco\\resources'
    const expectedPackagedExt = join(resourcesPath, 'gemini-web', 'extension')
    const expectedDevExt = join(repoRoot, 'resources', 'gemini-web', 'extension')
    const expectedPackagedBin = join(resourcesPath, 'gemini-web', 'bin')
    const expectedDevBin = join(repoRoot, 'native', 'coco-window-host', '.build')

    // Packaged mode: always resolve resources/gemini-web/{extension,bin}.
    expect(
      await resolveDefaultExtensionSourceDir({
        repoRoot,
        resourcesPath,
        isPackaged: true,
        pathExists: () => false
      })
    ).toBe(expectedPackagedExt)
    expect(
      await resolveWindowHostBinDir({
        repoRoot,
        resourcesPath,
        isPackaged: true,
        pathExists: () => false
      })
    ).toBe(expectedPackagedBin)

    // Dev mode (no explicit isPackaged): prefer repo devDir when present, avoid default Electron resourcesPath.
    expect(
      await resolveDefaultExtensionSourceDir({
        repoRoot,
        resourcesPath,
        pathExists: (p) =>
          p === join(expectedDevExt, 'manifest.json') ||
          p === join(expectedPackagedExt, 'manifest.json')
      })
    ).toBe(expectedDevExt)
    expect(
      await resolveDefaultExtensionSourceDir({
        repoRoot,
        resourcesPath,
        pathExists: (p) => p === join(expectedPackagedExt, 'manifest.json')
      })
    ).toBe(expectedPackagedExt)
    expect(await resolveDefaultExtensionSourceDir(repoRoot)).toBe(expectedDevExt)

    expect(
      await resolveWindowHostBinDir({
        repoRoot,
        resourcesPath,
        pathExists: (p) => p === join(expectedDevBin, COCO_WINDOW_HOST_MANIFEST_NAME)
      })
    ).toBe(expectedDevBin)
    expect(
      await resolveWindowHostBinDir({
        repoRoot,
        resourcesPath,
        pathExists: (p) => p === join(expectedPackagedBin, COCO_WINDOW_HOST_MANIFEST_NAME)
      })
    ).toBe(expectedPackagedBin)
    expect(
      await resolveWindowHostBinDir({
        repoRoot,
        resourcesPath,
        pathExists: () => false
      })
    ).toBe(expectedDevBin)

    // Dev mode without explicit repoRoot: walk up from out/main and out/main/chunks.
    const fakeRepo = await makeTempDir('coco-dev-walk-')
    const fakeExt = join(fakeRepo, 'resources', 'gemini-web', 'extension')
    const fakeBin = join(fakeRepo, 'native', 'coco-window-host', '.build')
    await mkdir(fakeExt, { recursive: true })
    await mkdir(fakeBin, { recursive: true })
    await writeFile(join(fakeExt, 'manifest.json'), '{}', 'utf8')
    await writeFile(join(fakeBin, COCO_WINDOW_HOST_MANIFEST_NAME), '{}', 'utf8')
    const outMain = join(fakeRepo, 'out', 'main')
    const outChunks = join(fakeRepo, 'out', 'main', 'chunks')
    await mkdir(outChunks, { recursive: true })

    expect(await resolveDefaultExtensionSourceDir({ startDir: outMain })).toBe(fakeExt)
    expect(await resolveDefaultExtensionSourceDir({ startDir: outChunks })).toBe(fakeExt)
    expect(await resolveWindowHostBinDir({ startDir: outMain })).toBe(fakeBin)
    expect(await resolveWindowHostBinDir({ startDir: outChunks })).toBe(fakeBin)
  })
})
