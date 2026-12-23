import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SingleSlotStandbyPool } from '../../provider-process/standby-prewarm'
import {
  buildStandbyLaunchKey,
  resolveIsolatedCodexStandbyEnv,
  serializeStandbyPathKey
} from '../../provider-process/standby-launch-key'
import { resolveRelayedOrStandbyCodexConnection } from './codex-app-server-connection-timing'
import type { CodexAppServerConnection } from './codex-app-server-connection-types'
import type { CodexAppServerRelayAs, OpenedCodexRelay } from './codex-app-server-relay'
import {
  getCodexTimingSamples,
  resetCodexTimingDiagnostics
} from '../diagnostics/codex-timing-diagnostics'
import {
  prefetchCodexConfiguredLaunchDefaults,
  readCodexConfiguredLaunchDefaults
} from '../structured/launch/codex-configured-launch-defaults'
import {
  buildCodexStandbySpecCacheKey,
  getCachedCodexStandbySpec,
  invalidateCodexStandbyLaunchCache,
  setCachedCodexStandbySpec
} from '../../runtime/agent-session/prewarm/codex-standby-launch-cache'
import type { LaunchEnvironmentSettings } from '../../runtime/agent-session/launch/structured-agent-launch-support'

function fakeConnection(pid: number, launchPath?: CodexAppServerConnection['launchPath']) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double
  return {
    pid,
    closed: false,
    launchPath,
    connectDurationMs: 4
  } as unknown as CodexAppServerConnection
}

function fakeRelayed(reattached: boolean): OpenedCodexRelay {
  return {
    reattached,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double
    child: {} as never,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double
    managed: {} as never,
    connectionRelay: {
      reattached,
      ownServer: true,
      releaseOutput: () => {},
      endedWork: () => undefined,
      openWork: () => undefined,
      recordSeq: () => null,
      replayThrough: () => 0
    }
  }
}

describe('Windows relayed Codex connection standby routing', () => {
  beforeEach(() => {
    resetCodexTimingDiagnostics()
    invalidateCodexStandbyLaunchCache()
  })

  afterEach(() => {
    resetCodexTimingDiagnostics()
    invalidateCodexStandbyLaunchCache()
  })

  it('prefers existing session reattach over standby so kept runs are never bypassed', async () => {
    const relayCalls: CodexAppServerRelayAs['only'][] = []
    const takeStandby = vi.fn(async () => ({ connection: fakeConnection(200, 'standby_hit') }))
    const existingRelay = fakeRelayed(true)

    const result = await resolveRelayedOrStandbyCodexConnection({
      relayAs: { chatKey: 'chat-kept-1' },
      initialize: false,
      isDefaultSpawn: true,
      allowStandby: true,
      frontPinned: false,
      connectStartedAt: Date.now(),
      openRelayed: async (next) => {
        relayCalls.push(next.only)
        return next.only === 'reattach' ? existingRelay : null
      },
      takeStandby
    })

    expect(relayCalls).toEqual(['reattach'])
    expect(result.relayed).toBe(existingRelay)
    expect(result.taken).toBeNull()
    expect(takeStandby).not.toHaveBeenCalled()
  })

  it('takes prewarmed standby on a brand-new Windows relayed chat without spawning a relay first', async () => {
    const relayCalls: CodexAppServerRelayAs['only'][] = []
    const standbyConn = { connection: fakeConnection(301, 'standby_hit') }
    const takeStandby = vi.fn(async () => standbyConn)

    const result = await resolveRelayedOrStandbyCodexConnection({
      relayAs: { chatKey: 'chat-new-1' },
      initialize: false,
      isDefaultSpawn: true,
      allowStandby: true,
      frontPinned: false,
      connectStartedAt: Date.now() - 5,
      openRelayed: async (next) => {
        relayCalls.push(next.only)
        return null
      },
      takeStandby
    })

    expect(relayCalls).toEqual(['reattach'])
    expect(result.relayed).toBeNull()
    expect(result.taken).toBe(standbyConn)
    expect(takeStandby).toHaveBeenCalledTimes(1)

    const connectSamples = getCodexTimingSamples().filter((s) => s.stage === 'connect_done')
    expect(connectSamples).toHaveLength(1)
    expect(connectSamples[0]?.path).toBe('standby_hit')
    expect(connectSamples[0]?.sessionId).toBe('chat-new-1')
  })

  it('falls back to relay spawn and preserves standbyMissReason when standby pool misses', async () => {
    const relayCalls: CodexAppServerRelayAs['only'][] = []
    const spawnedRelay = fakeRelayed(false)

    const result = await resolveRelayedOrStandbyCodexConnection({
      relayAs: { chatKey: 'chat-cold-1' },
      initialize: false,
      isDefaultSpawn: true,
      allowStandby: true,
      frontPinned: false,
      connectStartedAt: Date.now(),
      openRelayed: async (next) => {
        relayCalls.push(next.only)
        return next.only === 'spawn' ? spawnedRelay : null
      },
      takeStandby: async (onMiss) => {
        onMiss('no_slot')
        return null
      }
    })

    expect(relayCalls).toEqual(['reattach', 'spawn'])
    expect(result.relayed).toBe(spawnedRelay)
    expect(result.taken).toBeNull()
    expect(result.standbyMissReason).toBe('no_slot')
  })

  it('never bypasses daemon relay when the chat has a pinned tool relay front', async () => {
    const relayCalls: CodexAppServerRelayAs['only'][] = []
    const spawnedRelay = fakeRelayed(false)
    const takeStandby = vi.fn(async () => ({ connection: fakeConnection(302, 'standby_hit') }))

    const result = await resolveRelayedOrStandbyCodexConnection({
      relayAs: { chatKey: 'chat-pinned-1' },
      initialize: false,
      isDefaultSpawn: true,
      allowStandby: true,
      frontPinned: true,
      connectStartedAt: Date.now(),
      openRelayed: async (next) => {
        relayCalls.push(next.only)
        return spawnedRelay
      },
      takeStandby
    })

    expect(relayCalls).toEqual([undefined])
    expect(result.relayed).toBe(spawnedRelay)
    expect(result.taken).toBeNull()
    expect(takeStandby).not.toHaveBeenCalled()
  })

  it('waits for an in-flight standby prewarm and refuses cross-account / cross-cwd claims', async () => {
    const pool = new SingleSlotStandbyPool()
    try {
      const baseEnv = { PATH: 'C:\\Windows\\System32', CODEX_HOME: 'C:\\Users\\demo\\.codex-a' }
      const keyA = buildStandbyLaunchKey(
        {
          kind: 'codex',
          command: 'C:\\Tools\\codex.exe',
          args: ['app-server'],
          cwd: 'C:\\Work\\proj-a',
          env: baseEnv,
          envToDelete: [],
          accountHomeKey: serializeStandbyPathKey('C:\\Users\\demo\\.codex-a', 'win32'),
          binaryFingerprint: 'fp-1'
        },
        'win32'
      )
      const keyOtherAccount = buildStandbyLaunchKey(
        {
          kind: 'codex',
          command: 'C:\\Tools\\codex.exe',
          args: ['app-server'],
          cwd: 'C:\\Work\\proj-a',
          env: { ...baseEnv, CODEX_HOME: 'C:\\Users\\demo\\.codex-b' },
          envToDelete: [],
          accountHomeKey: serializeStandbyPathKey('C:\\Users\\demo\\.codex-b', 'win32'),
          binaryFingerprint: 'fp-1'
        },
        'win32'
      )

      let resolvePrewarm!: () => void
      const prewarmGate = new Promise<void>((resolve) => {
        resolvePrewarm = resolve
      })
      const disposed = vi.fn(async () => {})
      await pool.prewarm({
        key: keyA,
        kind: 'codex',
        agent: 'codex',
        create: async () => {
          await prewarmGate
          return {
            value: { pid: 9001 },
            isAlive: () => true,
            dispose: disposed
          }
        }
      })

      // In-flight wait succeeds for matching account + cwd.
      const takePromise = pool.takeWithReason<{ pid: number }>(keyA, 'codex')
      resolvePrewarm()
      const hit = await takePromise
      expect(hit.handle?.value.pid).toBe(9001)

      // Cross-account claim is strictly rejected with key_mismatch.
      await pool.prewarm({
        key: keyA,
        kind: 'codex',
        agent: 'codex',
        create: async () => ({ value: { pid: 9002 }, isAlive: () => true, dispose: disposed })
      })
      const crossAccount = await pool.takeWithReason<{ pid: number }>(keyOtherAccount, 'codex')
      expect(crossAccount.handle).toBeNull()
      expect(crossAccount.missReason).toBe('key_mismatch')

      // Non-delegable credentials are strictly rejected by isolation check.
      expect(
        resolveIsolatedCodexStandbyEnv({
          platform: 'win32',
          baseEnv: {},
          env: { ...baseEnv, ORCA_MCP_TOKEN: 'secret' },
          envToDelete: []
        })
      ).toBeNull()
    } finally {
      await pool.resetForTests()
    }
  })

  it('reuses prefetched config/read launch defaults for matching cwd and falls back on mismatch', async () => {
    const request = vi.fn(async () => ({
      config: { model: 'gpt-5.3-codex', model_reasoning_effort: 'high', service_tier: 'fast' }
    }))
    const conn = { request }

    prefetchCodexConfiguredLaunchDefaults(conn, 'C:\\Work\\ProjA')
    const cached = await readCodexConfiguredLaunchDefaults(conn, 3_000, 'c:\\work\\proja')
    expect(cached).toEqual({
      model: 'gpt-5.3-codex',
      effort: 'high',
      serviceTier: 'fast'
    })
    expect(request).toHaveBeenCalledTimes(1)

    // Subsequent call on another cwd performs a fresh config/read.
    await readCodexConfiguredLaunchDefaults(conn, 3_000, 'C:\\Work\\ProjB')
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('deduplicates repeated prefetchCodexConfiguredLaunchDefaults for the same cwd and re-prefetches on cwd change', async () => {
    const request = vi.fn(async (_method: string, params?: unknown) => {
      const cwd =
        typeof params === 'object' &&
        params !== null &&
        'cwd' in params &&
        typeof params.cwd === 'string'
          ? params.cwd
          : ''
      return {
        config: {
          model: cwd.toLowerCase().includes('projb') ? 'gpt-5.4-codex' : 'gpt-5.3-codex',
          model_reasoning_effort: 'high',
          service_tier: 'fast'
        }
      }
    })
    const conn = { request }

    prefetchCodexConfiguredLaunchDefaults(conn, 'C:\\Work\\ProjA')
    prefetchCodexConfiguredLaunchDefaults(conn, 'c:\\work\\proja')
    expect(request).toHaveBeenCalledTimes(1)

    const cachedA = await readCodexConfiguredLaunchDefaults(conn, 3_000, 'C:\\Work\\ProjA')
    expect(cachedA).toEqual({
      model: 'gpt-5.3-codex',
      effort: 'high',
      serviceTier: 'fast'
    })
    expect(request).toHaveBeenCalledTimes(1)

    prefetchCodexConfiguredLaunchDefaults(conn, 'C:\\Work\\ProjA')
    prefetchCodexConfiguredLaunchDefaults(conn, 'C:\\Work\\ProjB')
    expect(request).toHaveBeenCalledTimes(3)

    const cachedB = await readCodexConfiguredLaunchDefaults(conn, 3_000, 'c:\\work\\projb')
    expect(cachedB).toEqual({
      model: 'gpt-5.4-codex',
      effort: 'high',
      serviceTier: 'fast'
    })
    expect(request).toHaveBeenCalledTimes(3)
  })

  it('invalidates Codex standby launch spec cache on settings/account change and explicit invalidation', () => {
    const baseSettings: LaunchEnvironmentSettings = {
      agentDefaultEnv: {},
      nativeChatInheritShellEnvironment: true,
      nativeChatShellEnvironmentVariables: [],
      httpProxyUrl: '',
      httpProxyBypassRules: '',
      httpProxyInjectChildEnv: false
    }
    const key1 = buildCodexStandbySpecCacheKey({
      workDir: 'C:\\Work\\App',
      accountHomePath: 'C:\\Users\\a\\.codex',
      settings: baseSettings,
      platform: 'win32'
    })
    const key2 = buildCodexStandbySpecCacheKey({
      workDir: 'C:\\Work\\App',
      accountHomePath: 'C:\\Users\\b\\.codex',
      settings: baseSettings,
      platform: 'win32'
    })
    const key3 = buildCodexStandbySpecCacheKey({
      workDir: 'C:\\Work\\App',
      accountHomePath: 'C:\\Users\\a\\.codex',
      settings: { ...baseSettings, httpProxyUrl: 'http://127.0.0.1:7890' },
      platform: 'win32'
    })

    expect(key1).not.toBe(key2)
    expect(key1).not.toBe(key3)

    const fakeSpec = {
      launch: { command: 'codex', args: ['app-server'], cwd: 'C:\\Work\\App', env: {} },
      codexHomePath: 'C:\\Users\\a\\.codex',
      binaryFingerprint: 'fp-1',
      key: 'codex:abc'
    }
    setCachedCodexStandbySpec(key1, fakeSpec, 1_000)
    expect(getCachedCodexStandbySpec(key1, 2_000)).toEqual(fakeSpec)
    expect(getCachedCodexStandbySpec(key1, 35_000)).toBeNull()

    setCachedCodexStandbySpec(key1, fakeSpec, 1_000)
    invalidateCodexStandbyLaunchCache()
    expect(getCachedCodexStandbySpec(key1, 1_500)).toBeNull()
  })
})
