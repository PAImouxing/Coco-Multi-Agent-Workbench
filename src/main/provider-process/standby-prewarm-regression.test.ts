import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sharedStandbyPrewarmPool, SingleSlotStandbyPool } from './standby-prewarm'
import {
  clearStructuredAgentStandby,
  openCancellableStandbyHandle,
  prewarmStructuredAgentStandby
} from '../runtime/agent-session/prewarm/structured-agent-standby-prewarm'
import { prewarmAcpStandby } from '../runtime/agent-session/prewarm/acp-standby-prewarm'
import {
  buildCodexStandbySpecCacheKey,
  getCachedCodexStandbySpec
} from '../runtime/agent-session/prewarm/codex-standby-launch-cache'
import { DEFAULT_STANDBY_REWARM_DELAY_MS } from '../runtime/agent-session/prewarm/standby-rewarm-scheduler'
import * as codexStructuredLaunchSpec from '../codex/structured/launch/codex-structured-launch-spec'
import type { LaunchEnvironmentSettings } from '../runtime/agent-session/launch/structured-agent-launch-support'

function createFakeHandle(label: string) {
  let alive = true
  const dispose = vi.fn(async () => {
    alive = false
  })
  return {
    value: { label },
    isAlive: () => alive,
    dispose,
    killSilently: () => {
      alive = false
    }
  }
}

async function writeStubBinary(dir: string, name: string): Promise<string> {
  const filePath = join(dir, process.platform === 'win32' ? `${name}.exe` : name)
  await writeFile(filePath, `stub-${name}-binary`, 'utf8')
  if (process.platform !== 'win32') {
    await chmod(filePath, 0o755)
  }
  return filePath
}

function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve()
  }
}

const MINIMAL_SETTINGS: LaunchEnvironmentSettings = {
  agentDefaultEnv: {},
  nativeChatInheritShellEnvironment: false,
  nativeChatShellEnvironmentVariables: [],
  httpProxyUrl: '',
  httpProxyBypassRules: '',
  httpProxyInjectChildEnv: false
}

describe('SingleSlotStandbyPool P1 regressions', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits for background cleanup of an evicted initializing Codex slot before starting a replacement slot', async () => {
    let nowMs = 1_000
    const pool = new SingleSlotStandbyPool(() => nowMs, 2)
    let live = 0
    let peak = 0
    let slot1CloseCalled = false
    let slot3Started = false
    const slot1Open = createDeferred<{ closed: boolean; close: () => Promise<void> }>()
    const slot1Close = createDeferred<void>()
    const trackHandle = (label: string) => {
      live += 1
      peak = Math.max(peak, live)
      const base = createFakeHandle(label)
      return {
        ...base,
        dispose: async () => {
          await base.dispose()
          live -= 1
        }
      }
    }

    await pool.prewarm({
      key: 'codex:slot1',
      kind: 'codex',
      agent: 'codex',
      create: (signal, registerCleanup) =>
        openCancellableStandbyHandle(
          () => {
            live += 1
            peak = Math.max(peak, live)
            return slot1Open.promise
          },
          signal,
          {
            isAlive: (v) => !v.closed,
            close: (v) => v.close(),
            onBackgroundCleanup: registerCleanup
          }
        )
    })
    nowMs = 2_000
    await pool.prewarm({
      key: 'codex:slot2',
      kind: 'codex',
      agent: 'codex',
      create: async () => trackHandle('slot2')
    })
    await vi.waitFor(() => {
      expect(pool.peekState()).toMatchObject({ key: 'codex:slot2', settled: true, slotCount: 2 })
    })

    // Prewarming slot 3 evicts initializing slot 1; slot 3 must wait until slot 1's late open closes.
    nowMs = 3_000
    await pool.prewarm({
      key: 'codex:slot3',
      kind: 'codex',
      agent: 'codex',
      create: async () => {
        slot3Started = true
        return trackHandle('slot3')
      }
    })
    await flushMicrotasks()
    expect(slot3Started).toBe(false)
    expect(peak).toBe(2)

    slot1Open.resolve({
      closed: false,
      close: async () => {
        slot1CloseCalled = true
        await slot1Close.promise
        live -= 1
      }
    })
    await vi.waitFor(() => {
      expect(slot1CloseCalled).toBe(true)
    })
    await flushMicrotasks()
    expect(slot3Started).toBe(false)
    expect(peak).toBe(2)

    slot1Close.resolve()
    await vi.waitFor(() => {
      expect(slot3Started).toBe(true)
      expect(pool.peekState()).toMatchObject({ key: 'codex:slot3', settled: true, slotCount: 2 })
    })
    expect(peak).toBe(2)
    expect(live).toBe(2)
    expect((await pool.take<{ label: string }>('codex:slot3', 'codex'))?.value.label).toBe('slot3')
    await pool.disposeAll()
  })

  it('drops in-flight rewarm and does not restore targets after clearStructuredAgentStandby, and rejects stale ACP prewarm', async () => {
    if (process.platform === 'linux') {
      return
    }
    vi.useFakeTimers()
    const tempDir = await mkdtemp(join(tmpdir(), 'coco-standby-stale-rewarm-'))
    await writeStubBinary(tempDir, 'codex')
    await writeStubBinary(tempDir, 'opencode')

    let handleIndex = 0
    const capturedKeys: string[] = []
    const originalPrewarm = SingleSlotStandbyPool.prototype.prewarm
    const prewarmSpy = vi.spyOn(sharedStandbyPrewarmPool, 'prewarm').mockImplementation(function (
      this: SingleSlotStandbyPool,
      args
    ) {
      capturedKeys.push(args.key)
      const fake = createFakeHandle(`codex-stale-${++handleIndex}`)
      return originalPrewarm.call(this, { ...args, create: async () => fake })
    })

    const pendingHome = createDeferred<{ variable: string; path: string }>()
    const resolveAccountHome = vi
      .fn<() => Promise<{ variable: string; path: string }>>()
      .mockResolvedValueOnce({ variable: 'CODEX_HOME', path: tempDir })
      .mockImplementationOnce(() => pendingHome.promise)
    const hostContext = {
      getSettings: () => ({ ...MINIMAL_SETTINGS, agentDefaultEnv: { codex: { PATH: tempDir } } }),
      resolveAccountHome
    }

    try {
      await sharedStandbyPrewarmPool.resetForTests()
      expect(
        await prewarmStructuredAgentStandby({ agent: 'codex', workDir: tempDir }, hostContext)
      ).toEqual({ started: true })
      expect(prewarmSpy).toHaveBeenCalledTimes(1)

      const taken1 = await sharedStandbyPrewarmPool.takeWithReason<{ label: string }>(
        capturedKeys[0],
        'codex'
      )
      expect(taken1.handle?.value.label).toBe('codex-stale-1')
      await vi.advanceTimersByTimeAsync(DEFAULT_STANDBY_REWARM_DELAY_MS + 20)
      await vi.waitFor(() => {
        expect(resolveAccountHome).toHaveBeenCalledTimes(2)
      })

      await clearStructuredAgentStandby('security-clear')
      pendingHome.resolve({ variable: 'CODEX_HOME', path: tempDir })
      await flushMicrotasks()
      expect(prewarmSpy).toHaveBeenCalledTimes(1)
      expect(sharedStandbyPrewarmPool.peekState().hasSlot).toBe(false)

      await originalPrewarm.call(sharedStandbyPrewarmPool, {
        key: 'codex:probe-no-target',
        kind: 'codex',
        agent: 'codex',
        create: async () => createFakeHandle('probe')
      })
      const probe = await sharedStandbyPrewarmPool.takeWithReason('codex:probe-no-target', 'codex')
      expect(probe.handle).not.toBeNull()
      await vi.advanceTimersByTimeAsync(DEFAULT_STANDBY_REWARM_DELAY_MS * 3)
      expect(resolveAccountHome).toHaveBeenCalledTimes(2)
      expect(prewarmSpy).toHaveBeenCalledTimes(1)

      const acpResult = await prewarmAcpStandby(
        'opencode',
        tempDir,
        'ask',
        {
          getSettings: () => ({
            ...MINIMAL_SETTINGS,
            agentDefaultEnv: { opencode: { PATH: tempDir } }
          }),
          resolveAccountHome: async () => ({ kind: 'opencode', locator: { kind: 'unmanaged' } })
        },
        () => true
      )
      expect(acpResult).toEqual({ started: false, reason: 'invalidated' })
      expect(prewarmSpy).toHaveBeenCalledTimes(1)
    } finally {
      prewarmSpy.mockRestore()
      await clearStructuredAgentStandby('test-cleanup')
      await sharedStandbyPrewarmPool.resetForTests()
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it('keeps aborted in-flight take cleanup on the retirement chain for replacement prewarm and disposeAll', async () => {
    let nowMs = 1_000
    const pool = new SingleSlotStandbyPool(() => nowMs, 2)
    let live = 0
    let peak = 0
    let slotACloseCount = 0
    let slotCStarted = false
    const slotAOpen = createDeferred<{ closed: boolean; close: () => Promise<void> }>()
    const slotAClose = createDeferred<void>()
    const trackHandle = (label: string) => {
      live += 1
      peak = Math.max(peak, live)
      const base = createFakeHandle(label)
      return {
        ...base,
        dispose: async () => {
          await base.dispose()
          live -= 1
        }
      }
    }

    await pool.prewarm({
      key: 'codex:slotA',
      kind: 'codex',
      agent: 'codex',
      create: (signal, registerCleanup) =>
        openCancellableStandbyHandle(
          () => {
            live += 1
            peak = Math.max(peak, live)
            return slotAOpen.promise
          },
          signal,
          {
            isAlive: (v) => !v.closed,
            close: (v) => v.close(),
            onBackgroundCleanup: registerCleanup
          }
        )
    })
    nowMs = 2_000
    await pool.prewarm({
      key: 'codex:slotB',
      kind: 'codex',
      agent: 'codex',
      create: async () => trackHandle('slotB')
    })
    await vi.waitFor(() => {
      expect(pool.peekState()).toMatchObject({ key: 'codex:slotB', settled: true, slotCount: 2 })
    })

    const takeAbort = new AbortController()
    const takePromise = pool.takeWithReason('codex:slotA', 'codex', takeAbort.signal)
    takeAbort.abort()
    const takeResult = await takePromise
    expect(takeResult).toEqual({ handle: null, missReason: 'aborted' })

    // Prewarming slot C immediately must wait for slot A's late-open cleanup to finish so peak <= 2.
    nowMs = 3_000
    await pool.prewarm({
      key: 'codex:slotC',
      kind: 'codex',
      agent: 'codex',
      create: async () => {
        slotCStarted = true
        return trackHandle('slotC')
      }
    })
    await flushMicrotasks()
    expect(slotCStarted).toBe(false)
    expect(peak).toBe(2)

    slotAOpen.resolve({
      closed: false,
      close: async () => {
        slotACloseCount += 1
        await slotAClose.promise
        live -= 1
      }
    })
    await vi.waitFor(() => {
      expect(slotACloseCount).toBe(1)
    })
    await flushMicrotasks()
    expect(slotCStarted).toBe(false)
    expect(peak).toBe(2)

    let disposedAll = false
    const disposePromise = pool.disposeAll().then(() => {
      disposedAll = true
    })
    await flushMicrotasks()
    expect(disposedAll).toBe(false)

    slotAClose.resolve()
    await disposePromise
    expect(disposedAll).toBe(true)
    expect(slotACloseCount).toBe(1)
    expect(peak).toBe(2)
    expect(live).toBe(0)
  })

  it('rewarms the exact taken slot key across same-agent workDirs and ACP permissionModes', async () => {
    if (process.platform === 'linux') {
      return
    }
    vi.useFakeTimers()
    const tempDir = await mkdtemp(join(tmpdir(), 'coco-standby-rewarm-key-'))
    const binDir = join(tempDir, 'bin')
    const dirA = join(tempDir, 'proj-a')
    const dirB = join(tempDir, 'proj-b')
    await mkdir(binDir, { recursive: true })
    await mkdir(dirA, { recursive: true })
    await mkdir(dirB, { recursive: true })
    await writeStubBinary(binDir, 'codex')
    await writeStubBinary(binDir, 'opencode')

    let handleIndex = 0
    const prewarmCalls: { key: string; agent: string }[] = []
    const originalPrewarm = SingleSlotStandbyPool.prototype.prewarm
    const prewarmSpy = vi.spyOn(sharedStandbyPrewarmPool, 'prewarm').mockImplementation(function (
      this: SingleSlotStandbyPool,
      args
    ) {
      prewarmCalls.push({ key: args.key, agent: args.agent })
      const fake = createFakeHandle(`${args.agent}-${++handleIndex}`)
      return originalPrewarm.call(this, { ...args, create: async () => fake })
    })

    const codexContext = {
      getSettings: () => ({ ...MINIMAL_SETTINGS, agentDefaultEnv: { codex: { PATH: binDir } } }),
      resolveAccountHome: async () => ({ variable: 'CODEX_HOME', path: tempDir })
    }
    const acpContext = {
      getSettings: () => ({ ...MINIMAL_SETTINGS, agentDefaultEnv: { opencode: { PATH: binDir } } })
    }

    try {
      await sharedStandbyPrewarmPool.resetForTests()
      expect(
        await prewarmStructuredAgentStandby({ agent: 'codex', workDir: dirA }, codexContext)
      ).toEqual({ started: true })
      expect(
        await prewarmStructuredAgentStandby({ agent: 'codex', workDir: dirB }, codexContext)
      ).toEqual({ started: true })
      expect(prewarmCalls).toHaveLength(2)
      const [keyCodexA, keyCodexB] = prewarmCalls.map((c) => c.key)
      expect(keyCodexA).not.toBe(keyCodexB)

      const takenCodexA = await sharedStandbyPrewarmPool.takeWithReason(keyCodexA, 'codex')
      expect(takenCodexA.handle).not.toBeNull()
      await vi.advanceTimersByTimeAsync(DEFAULT_STANDBY_REWARM_DELAY_MS + 20)
      await vi.waitFor(() => {
        expect(prewarmCalls).toHaveLength(3)
      })
      expect(prewarmCalls[2]).toEqual({ key: keyCodexA, agent: 'codex' })

      await clearStructuredAgentStandby('switch-to-acp')
      prewarmCalls.length = 0

      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'opencode', workDir: dirA, permissionMode: 'ask' },
          acpContext
        )
      ).toEqual({ started: true })
      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'opencode', workDir: dirA, permissionMode: 'auto' },
          acpContext
        )
      ).toEqual({ started: true })
      expect(prewarmCalls).toHaveLength(2)
      const [keyAsk, keyAuto] = prewarmCalls.map((c) => c.key)
      expect(keyAsk).not.toBe(keyAuto)

      const takenAsk = await sharedStandbyPrewarmPool.takeWithReason(keyAsk, 'acp')
      expect(takenAsk.handle).not.toBeNull()
      await vi.advanceTimersByTimeAsync(DEFAULT_STANDBY_REWARM_DELAY_MS + 20)
      await vi.waitFor(() => {
        expect(prewarmCalls).toHaveLength(3)
      })
      expect(prewarmCalls[2]).toEqual({ key: keyAsk, agent: 'opencode' })
    } finally {
      prewarmSpy.mockRestore()
      await clearStructuredAgentStandby('test-cleanup')
      await sharedStandbyPrewarmPool.resetForTests()
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it('does not repopulate Codex launch spec cache when security clear runs mid-resolution', async () => {
    if (process.platform === 'linux') {
      return
    }
    const tempDir = await mkdtemp(join(tmpdir(), 'coco-standby-stale-cache-'))
    await writeStubBinary(tempDir, 'codex')

    const pendingArgs = createDeferred<{ userArgs: string[]; args: string[] }>()
    const originalBuildArgs = codexStructuredLaunchSpec.buildCodexAppServerArgs
    const buildArgsSpy = vi
      .spyOn(codexStructuredLaunchSpec, 'buildCodexAppServerArgs')
      .mockImplementationOnce(() => pendingArgs.promise)
      .mockImplementation((input) => originalBuildArgs(input))

    const originalPrewarm = SingleSlotStandbyPool.prototype.prewarm
    const prewarmSpy = vi.spyOn(sharedStandbyPrewarmPool, 'prewarm').mockImplementation(function (
      this: SingleSlotStandbyPool,
      args
    ) {
      return originalPrewarm.call(this, { ...args, create: async () => createFakeHandle('fresh') })
    })

    const settings: LaunchEnvironmentSettings = {
      ...MINIMAL_SETTINGS,
      agentDefaultEnv: { codex: { PATH: tempDir } }
    }
    const hostContext = {
      getSettings: () => settings,
      resolveAccountHome: async () => ({ variable: 'CODEX_HOME', path: tempDir })
    }
    const cacheKey = buildCodexStandbySpecCacheKey({
      workDir: tempDir,
      accountHomePath: tempDir,
      settings
    })

    try {
      await clearStructuredAgentStandby('test-init')
      await sharedStandbyPrewarmPool.resetForTests()

      const stalePrewarmPromise = prewarmStructuredAgentStandby(
        { agent: 'codex', workDir: tempDir },
        hostContext
      )
      await vi.waitFor(() => {
        expect(buildArgsSpy).toHaveBeenCalledTimes(1)
      })

      await clearStructuredAgentStandby('security-clear-mid-spec')
      pendingArgs.resolve({ userArgs: [], args: ['app-server', '--stale-arg'] })
      expect(await stalePrewarmPromise).toEqual({ started: false, reason: 'invalidated' })
      expect(getCachedCodexStandbySpec(cacheKey)).toBeNull()
      expect(prewarmSpy).not.toHaveBeenCalled()
      expect(sharedStandbyPrewarmPool.peekState().hasSlot).toBe(false)

      // Next prewarm must miss cache and re-resolve launch args rather than reusing stale spec.
      expect(
        await prewarmStructuredAgentStandby({ agent: 'codex', workDir: tempDir }, hostContext)
      ).toEqual({ started: true })
      expect(buildArgsSpy).toHaveBeenCalledTimes(2)
      expect(getCachedCodexStandbySpec(cacheKey)).not.toBeNull()
      expect(prewarmSpy).toHaveBeenCalledTimes(1)
    } finally {
      buildArgsSpy.mockRestore()
      prewarmSpy.mockRestore()
      await clearStructuredAgentStandby('test-cleanup')
      await sharedStandbyPrewarmPool.resetForTests()
      await rm(tempDir, { recursive: true, force: true })
    }
  })
})
