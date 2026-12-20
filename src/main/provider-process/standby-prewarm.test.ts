import { access, chmod, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildStandbyLaunchKey,
  DEFAULT_STANDBY_IDLE_TTL_MS,
  SingleSlotStandbyPool,
  type StandbyHandle
} from './standby-prewarm'
import {
  hasCallerSessionCredentials,
  hasEffectiveStandbyCredentials,
  isPlatformIsolatedAcpStandbyAgent,
  resolveIsolatedAcpStandbyEnv,
  serializeStandbyAccountHomeKey,
  STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS
} from './standby-launch-key'
import { resolveProviderChildEnv } from './provider-process-launch'
import {
  sealSharedToolProcessChild,
  sealStructuredSessionChildAsync,
  STRUCTURED_CHILD_ENV_TO_DELETE
} from '../runtime/agent-session/environment/structured-session-child-env'
import {
  openCancellableStandbyHandle,
  prewarmStructuredAgentStandby
} from '../runtime/agent-session/prewarm/structured-agent-standby-prewarm'
import { acpLaunchSpecFor } from '../acp/launch/acp-launch-registry'
import {
  acpPrivateTempConnect,
  cleanupUnusedPrivateTempConnect
} from '../acp/launch/acp-private-temp'
import type { AcpStructuredConnection } from '../acp/process/acp-structured-connection'
import * as processHost from '@orca/process-host'
import * as loginShellEnvironment from '../startup/shell-environment/login-shell-environment'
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

const MINIMAL_SETTINGS: LaunchEnvironmentSettings = {
  agentDefaultEnv: {},
  nativeChatInheritShellEnvironment: false,
  nativeChatShellEnvironmentVariables: [],
  httpProxyUrl: '',
  httpProxyBypassRules: '',
  httpProxyInjectChildEnv: false
}

describe('SingleSlotStandbyPool & buildStandbyLaunchKey', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('enforces platform-specific Codex vs strict ACP env matching in buildStandbyLaunchKey', () => {
    const base = {
      kind: 'codex' as const,
      command: 'codex',
      args: ['app-server'],
      cwd: join(tmpdir(), 'project-a'),
      env: { PATH: '/bin', CODEX_HOME: '/home/a' },
      envToDelete: ['ORCA_PANE_KEY']
    }
    const withChatIdentity = {
      ...base,
      env: {
        ...base.env,
        ORCA_AGENT_SESSION_ID: 'sess-123',
        ORCA_AGENT_SESSION_SPAWN_TOKEN: 'tok-abc',
        ORCA_CHAT_SCRATCH_DIR: '/scratch/sess-123'
      }
    }
    // Windows/macOS Codex ignores per-thread injected identity & scratch keys (no /proc spawn token readback).
    expect(buildStandbyLaunchKey(base, 'win32')).toBe(
      buildStandbyLaunchKey(withChatIdentity, 'win32')
    )
    // Linux Codex preserves ORCA_AGENT_SESSION_SPAWN_TOKEN because recovery probes /proc/<pid>/environ.
    expect(buildStandbyLaunchKey(base, 'linux')).not.toBe(
      buildStandbyLaunchKey(withChatIdentity, 'linux')
    )

    // ACP has no post-spawn env override, so it must NEVER ignore scratch or caller identity keys.
    const acpBase = { ...base, kind: 'acp' as const, command: 'hermes' }
    expect(
      buildStandbyLaunchKey(
        { ...acpBase, env: { ...acpBase.env, ORCA_CHAT_SCRATCH_DIR: '/scratch/s1' } },
        'win32'
      )
    ).not.toBe(buildStandbyLaunchKey(acpBase, 'win32'))
    expect(
      buildStandbyLaunchKey(
        { ...acpBase, env: { ...acpBase.env, ORCA_AGENT_SESSION_ID: 'sess-1' } },
        'win32'
      )
    ).not.toBe(buildStandbyLaunchKey(acpBase, 'win32'))

    expect(buildStandbyLaunchKey({ ...base, args: ['--yolo', 'app-server'] }, 'win32')).not.toBe(
      buildStandbyLaunchKey(base, 'win32')
    )
    expect(
      buildStandbyLaunchKey({ ...base, env: { ...base.env, CODEX_HOME: '/home/b' } }, 'win32')
    ).not.toBe(buildStandbyLaunchKey(base, 'win32'))
    expect(
      buildStandbyLaunchKey({ ...base, env: { ...base.env, ORCA_TERMINAL_HANDLE: 'w-1' } }, 'win32')
    ).not.toBe(buildStandbyLaunchKey(base, 'win32'))
  })

  it('transfers ownership once for Codex and ACP standby handles and never shares a handle twice', async () => {
    const pool = new SingleSlotStandbyPool()
    const codexHandle = createFakeHandle('codex-1')
    await pool.prewarm({
      key: 'codex:k1',
      kind: 'codex',
      agent: 'codex',
      create: async () => codexHandle
    })

    const first = await pool.take<{ label: string }>('codex:k1', 'codex')
    expect(first?.value.label).toBe('codex-1')
    expect(pool.peekState().hasSlot).toBe(false)
    expect(await pool.take('codex:k1', 'codex')).toBeNull()

    const acpHandle = createFakeHandle('antigravity-1')
    await pool.prewarm({
      key: 'acp:agy-1',
      kind: 'acp',
      agent: 'antigravity',
      create: async () => acpHandle
    })
    const takenAcp = await pool.take<{ label: string }>('acp:agy-1', 'acp')
    expect(takenAcp?.value.label).toBe('antigravity-1')
    expect(codexHandle.dispose).not.toHaveBeenCalled()
    expect(acpHandle.dispose).not.toHaveBeenCalled()
    await pool.disposeAll()
  })

  it('disposes old slot on key change or mismatch and cleans up on 60s idle TTL and shutdown', async () => {
    vi.useFakeTimers()
    const pool = new SingleSlotStandbyPool(() => Date.now())
    const h1 = createFakeHandle('first')
    const h2 = createFakeHandle('second')

    await pool.prewarm({ key: 'acp:k1', kind: 'acp', agent: 'gemini', create: async () => h1 })
    await Promise.resolve()
    // Switching key immediately disposes h1 and stores h2.
    await pool.prewarm({ key: 'acp:k2', kind: 'acp', agent: 'kimi', create: async () => h2 })
    await Promise.resolve()
    expect(h1.dispose).toHaveBeenCalledTimes(1)
    expect(pool.peekState()).toMatchObject({ hasSlot: true, key: 'acp:k2', agent: 'kimi' })

    // Idle 60s TTL disposes h2 cleanly.
    await vi.advanceTimersByTimeAsync(DEFAULT_STANDBY_IDLE_TTL_MS + 10)
    await vi.waitFor(() => {
      expect(h2.dispose).toHaveBeenCalledTimes(1)
    })
    expect(pool.peekState().hasSlot).toBe(false)

    // Key mismatch on take evicts stale slot and returns null.
    const h3 = createFakeHandle('third')
    await pool.prewarm({ key: 'codex:old', kind: 'codex', agent: 'codex', create: async () => h3 })
    await Promise.resolve()
    expect(await pool.take('codex:new', 'codex')).toBeNull()
    await vi.waitFor(() => {
      expect(h3.dispose).toHaveBeenCalledTimes(1)
    })

    // Shutdown disposes active slot and rejects further prewarm calls.
    const h4 = createFakeHandle('fourth')
    await pool.prewarm({ key: 'acp:k4', kind: 'acp', agent: 'cursor', create: async () => h4 })
    await vi.waitFor(() => {
      expect(pool.peekState().settled).toBe(true)
    })
    await pool.disposeAll()
    expect(h4.dispose).toHaveBeenCalledTimes(1)
    expect(
      await pool.prewarm({
        key: 'acp:after-shutdown',
        kind: 'acp',
        agent: 'gemini',
        create: async () => createFakeHandle('never')
      })
    ).toBe(false)
  })

  it('swallows creation failures quietly and enforces cooldown on repeated failures', async () => {
    let clock = 1_000
    const pool = new SingleSlotStandbyPool(() => clock)
    const failingFactory = vi.fn(async () => {
      throw new Error('binary missing')
    })

    const started1 = await pool.prewarm({
      key: 'acp:missing',
      kind: 'acp',
      agent: 'gemini',
      create: failingFactory,
      cooldownMs: 30_000
    })
    expect(started1).toBe(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(pool.peekState().hasSlot).toBe(false)

    // Within cooldown window: skipped without invoking factory again.
    clock += 10_000
    const started2 = await pool.prewarm({
      key: 'acp:missing',
      kind: 'acp',
      agent: 'gemini',
      create: failingFactory,
      cooldownMs: 30_000
    })
    expect(started2).toBe(false)
    expect(failingFactory).toHaveBeenCalledTimes(1)
    await pool.disposeAll()
  })

  it('skips prewarm safely for web/unsupported agents, missing directories, and unavailable catalogs', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'coco-standby-test-'))
    try {
      const missingDir = join(tempDir, 'does-not-exist')
      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'codex', workDir: missingDir },
          { getSettings: () => MINIMAL_SETTINGS }
        )
      ).toEqual({ started: false, reason: 'invalid-target' })

      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'custom-web-agent', workDir: tempDir },
          { getSettings: () => MINIMAL_SETTINGS }
        )
      ).toEqual({ started: false, reason: 'unsupported' })

      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'claude', workDir: tempDir },
          {
            getSettings: () => ({
              ...MINIMAL_SETTINGS,
              agentDefaultEnv: { claude: { PATH: tempDir } }
            })
          }
        )
      ).toEqual({ started: false, reason: 'unverified-binary' })

      const fakeClaude = join(tempDir, process.platform === 'win32' ? 'claude.exe' : 'claude')
      await writeFile(fakeClaude, 'stub-claude-binary', 'utf8')
      if (process.platform !== 'win32') {
        await chmod(fakeClaude, 0o755)
      }
      // Claude prewarm caches executable lookup only and must never spawn `claude --version` or a login shell subprocess.
      const loginEnvSpy = vi.spyOn(loginShellEnvironment, 'resolveLoginShellEnvironment')
      const spawnSpy = vi.spyOn(processHost, 'spawnProcess')
      try {
        expect(
          await prewarmStructuredAgentStandby(
            { agent: 'claude', workDir: tempDir },
            {
              getSettings: () => ({
                ...MINIMAL_SETTINGS,
                agentDefaultEnv: { claude: { PATH: tempDir } }
              })
            }
          )
        ).toEqual({ started: true, reason: 'preflight-cached' })
        // Second prewarm hits executable cache cleanly and still spawns zero child processes.
        expect(
          await prewarmStructuredAgentStandby(
            { agent: 'claude', workDir: tempDir },
            {
              getSettings: () => ({
                ...MINIMAL_SETTINGS,
                agentDefaultEnv: { claude: { PATH: tempDir } }
              })
            }
          )
        ).toEqual({ started: true, reason: 'preflight-cached' })
        expect(loginEnvSpy).toHaveBeenCalled()
        for (const [opts] of loginEnvSpy.mock.calls) {
          expect(opts?.cachedOnly).toBe(true)
        }
        expect(spawnSpy).not.toHaveBeenCalled()
      } finally {
        loginEnvSpy.mockRestore()
        spawnSpy.mockRestore()
      }

      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'gemini', workDir: tempDir },
          {
            getSettings: () => MINIMAL_SETTINGS,
            getModelCatalog: async () => ({
              read: async () => ({
                origin: 'unknown' as const,
                unavailable: { reason: 'notSignedIn' as const }
              })
            })
          }
        )
      ).toEqual({ started: false, reason: 'unavailable' })

      // ACP agents without sharedToolProcess require per-chat spawn env and skip standby cleanly.
      expect(
        await prewarmStructuredAgentStandby(
          { agent: 'gemini', workDir: tempDir },
          { getSettings: () => MINIMAL_SETTINGS }
        )
      ).toEqual({ started: false, reason: 'requires-session-env' })
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it('enforces peak <= 1 live standby handles across A -> B -> C rapid preemption while A disposes', async () => {
    const pool = new SingleSlotStandbyPool()
    let live = 0
    let peak = 0
    let releaseDisposeA!: () => void
    let bCreated = false
    let cCreated = false

    const hA = createFakeHandle('A')
    const baseDisposeA = hA.dispose
    hA.dispose = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        releaseDisposeA = resolve
      })
      live -= 1
      await baseDisposeA()
    })

    const hB = createFakeHandle('B')
    const hC = createFakeHandle('C')
    const baseDisposeC = hC.dispose
    hC.dispose = vi.fn(async () => {
      live -= 1
      await baseDisposeC()
    })

    // First standby A becomes live.
    await pool.prewarm({
      key: 'codex:a',
      kind: 'codex',
      agent: 'codex',
      create: async () => {
        live += 1
        peak = Math.max(peak, live)
        return hA
      }
    })
    await Promise.resolve()
    expect(live).toBe(1)
    expect(peak).toBe(1)

    // Rapid A -> B -> C preemption while A's dispose is still pending:
    // B is superseded before creating; C waits until A exits so peak stays strictly 1.
    await pool.prewarm({
      key: 'codex:b',
      kind: 'codex',
      agent: 'codex',
      create: async () => {
        bCreated = true
        live += 1
        peak = Math.max(peak, live)
        return hB
      }
    })
    await pool.prewarm({
      key: 'codex:c',
      kind: 'codex',
      agent: 'codex',
      create: async () => {
        cCreated = true
        live += 1
        peak = Math.max(peak, live)
        return hC
      }
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(bCreated).toBe(false)
    expect(cCreated).toBe(false)
    expect(peak).toBe(1)

    // Finish A's dispose: B stays skipped and only C spawns, keeping peak === 1.
    releaseDisposeA()
    await vi.waitFor(() => {
      expect(cCreated).toBe(true)
    })
    expect(bCreated).toBe(false)
    expect(peak).toBe(1)
    expect(live).toBe(1)
    expect(hA.dispose).toHaveBeenCalledTimes(1)

    const taken = await pool.take<{ label: string }>('codex:c', 'codex')
    expect(taken?.value.label).toBe('C')
    await pool.disposeAll()
  })

  it('closes a late-resolving Codex standby open handle exactly once when aborted mid-handshake', async () => {
    const abort = new AbortController()
    const close = vi.fn(async () => undefined)
    let resolveOpen!: (val: { closed: boolean; close: () => Promise<void> }) => void
    const openPromise = new Promise<{ closed: boolean; close: () => Promise<void> }>((resolve) => {
      resolveOpen = resolve
    })

    const handlePromise = openCancellableStandbyHandle(() => openPromise, abort.signal, {
      isAlive: (v) => !v.closed,
      close: (v) => v.close()
    })
    abort.abort()
    await expect(handlePromise).rejects.toThrow()

    // Underlying open finishes after cancellation: must close once and never leak.
    resolveOpen({ closed: false, close })
    await Promise.resolve()
    await Promise.resolve()
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('disposes in-flight take() handles when caller aborts or shutdown runs before ready settles', async () => {
    // Case 1: Caller Stop signal aborts while take() is awaiting create().
    const pool1 = new SingleSlotStandbyPool()
    const h1 = createFakeHandle('stop-during-take')
    let resolveCreate1!: (v: typeof h1) => void
    await pool1.prewarm({
      key: 'codex:stop',
      kind: 'codex',
      agent: 'codex',
      create: () =>
        new Promise<StandbyHandle<{ label: string }>>((resolve) => {
          resolveCreate1 = resolve
        })
    })
    const callerAbort = new AbortController()
    const taking1 = pool1.take('codex:stop', 'codex', callerAbort.signal)
    callerAbort.abort()
    resolveCreate1(h1)
    expect(await taking1).toBeNull()
    expect(h1.dispose).toHaveBeenCalledTimes(1)
    await pool1.disposeAll()

    // Case 2: disposeAll() runs while take() is awaiting create().
    const pool2 = new SingleSlotStandbyPool()
    const h2 = createFakeHandle('shutdown-during-take')
    let resolveCreate2!: (v: typeof h2) => void
    await pool2.prewarm({
      key: 'codex:shutdown',
      kind: 'codex',
      agent: 'codex',
      create: () =>
        new Promise<StandbyHandle<{ label: string }>>((resolve) => {
          resolveCreate2 = resolve
        })
    })
    const taking2 = pool2.take('codex:shutdown', 'codex')
    const shuttingDown = pool2.disposeAll()
    resolveCreate2(h2)
    expect(await taking2).toBeNull()
    await shuttingDown
    expect(h2.dispose).toHaveBeenCalledTimes(1)

    // Case 3: already-ready slot taken concurrently with synchronous disposeAll() disposes exactly once.
    const pool3 = new SingleSlotStandbyPool()
    const h3 = createFakeHandle('ready-then-shutdown')
    await pool3.prewarm({
      key: 'codex:ready-race',
      kind: 'codex',
      agent: 'codex',
      create: async () => h3
    })
    await Promise.resolve()
    await Promise.resolve()
    const taking3 = pool3.take('codex:ready-race', 'codex')
    const shutdown3 = pool3.disposeAll()
    expect(await taking3).toBeNull()
    await shutdown3
    expect(h3.dispose).toHaveBeenCalledTimes(1)
  })

  it('injects isolated TMPDIR/TEMP/TMP and removes the private temp folder on exit or pre-spawn abort', async () => {
    const dataDirectory = await mkdtemp(join(tmpdir(), 'coco-acp-private-temp-'))
    try {
      const antigravitySpec = acpLaunchSpecFor('antigravity')
      expect(antigravitySpec?.privateTempDirectory).toBe(true)
      if (!antigravitySpec) {
        return
      }
      let capturedEnv: Readonly<Record<string, string | undefined>> | undefined
      let exitCb: Parameters<AcpStructuredConnection['onExit']>[0] | undefined
      const connect = await acpPrivateTempConnect(
        {
          spec: antigravitySpec,
          dataDirectory,
          connect: (launch) => {
            capturedEnv = launch.env
            return {
              onExit: (cb) => {
                exitCb = cb
              }
            }
          }
        },
        () => undefined
      )
      connect({ command: 'agy', args: [], cwd: dataDirectory, env: {} }, {})
      const tempFolder = capturedEnv?.TMPDIR
      expect(tempFolder).toBeTruthy()
      if (!tempFolder) {
        return
      }
      expect(capturedEnv?.TEMP).toBe(tempFolder)
      expect(capturedEnv?.TMP).toBe(tempFolder)
      await expect(access(tempFolder)).resolves.toBeUndefined()

      exitCb?.({ code: 0, signal: null, processless: false })
      // Poll briefly for async folder removal triggered by onExit.
      await vi.waitFor(async () => {
        await expect(access(tempFolder)).rejects.toThrow()
      })

      // If final account check fails before connect() is invoked, unused temp folder is still cleaned up.
      const unusedConnect = await acpPrivateTempConnect(
        {
          spec: antigravitySpec,
          dataDirectory,
          connect: () => ({ onExit: () => undefined })
        },
        () => undefined
      )
      await cleanupUnusedPrivateTempConnect(unusedConnect)
      const remaining = await readdir(join(dataDirectory, 'acp-temp', 'antigravity')).catch(
        () => []
      )
      expect(remaining).toEqual([])
    } finally {
      await rm(dataDirectory, { recursive: true, force: true })
    }
  })

  it('enforces P0 session isolation boundaries for platform-isolated ACP standby claims and atomic account/permission keys', async () => {
    expect(isPlatformIsolatedAcpStandbyAgent('antigravity')).toBe(true)
    expect(isPlatformIsolatedAcpStandbyAgent('opencode')).toBe(true)
    expect(isPlatformIsolatedAcpStandbyAgent('gemini')).toBe(false)
    expect(isPlatformIsolatedAcpStandbyAgent('unknown-custom-agent')).toBe(false)

    // Prewarm seal must guarantee zero caller session credentials.
    const prewarmed = sealSharedToolProcessChild(
      {
        PATH: 'C:\\bin',
        ORCA_AGENT_SESSION_ID: 'leaked-session',
        ORCA_TERMINAL_HANDLE: 'leaked-worker',
        ORCA_BOT_TOOLS_TOKEN: 'leaked-bot',
        ORCA_MCP_TOKEN: 'leaked-mcp'
      },
      ['ORCA_CHAT_SCRATCH_DIR', 'ORCA_VISUALS_DIR']
    )
    expect(hasCallerSessionCredentials(prewarmed.env)).toBe(false)

    // Simulated live launch sealed for a normal non-worker Antigravity chat on Windows.
    const liveSealed = await sealStructuredSessionChildAsync({
      sessionId: 'chat-session-1',
      spawnToken: 'spawn-token-abc',
      env: { PATH: 'C:\\bin' },
      inheritedEnvToDelete: [
        ...STRUCTURED_CHILD_ENV_TO_DELETE,
        'ORCA_CHAT_SCRATCH_DIR',
        'ORCA_VISUALS_DIR'
      ]
    })

    // 1. Clean Windows non-worker Antigravity launch proves isolation and matches prewarm key atomically.
    const isolated = resolveIsolatedAcpStandbyEnv({
      agent: 'antigravity',
      sharedToolProcess: false,
      platform: 'win32',
      env: liveSealed.env,
      envToDelete: liveSealed.envToDelete
    })
    expect(isolated).not.toBeNull()
    expect(hasCallerSessionCredentials(isolated!.env)).toBe(false)

    const accountA = serializeStandbyAccountHomeKey({ kind: 'host', path: 'C:\\Users\\a\\.gemini' })
    const accountB = serializeStandbyAccountHomeKey({ kind: 'host', path: 'C:\\Users\\b\\.gemini' })
    const prewarmKey = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: prewarmed.env,
        envToDelete: prewarmed.envToDelete,
        accountHomeKey: accountA,
        permissionMode: 'ask'
      },
      'win32'
    )
    const claimKeyMatch = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: isolated!.env,
        envToDelete: isolated!.envToDelete,
        accountHomeKey: accountA,
        permissionMode: 'ask'
      },
      'win32'
    )
    const claimKeyDifferentAccount = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: isolated!.env,
        envToDelete: isolated!.envToDelete,
        accountHomeKey: accountB,
        permissionMode: 'ask'
      },
      'win32'
    )
    const claimKeyDifferentPermission = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: isolated!.env,
        envToDelete: isolated!.envToDelete,
        accountHomeKey: accountA,
        permissionMode: 'auto'
      },
      'win32'
    )
    expect(claimKeyMatch).toBe(prewarmKey)
    expect(claimKeyDifferentAccount).not.toBe(prewarmKey)
    expect(claimKeyDifferentPermission).not.toBe(prewarmKey)

    // 2. Fail-closed lie detectors: Linux, tokens, worker handles, scratch dirs, appBoundGrants, MCP servers, or unapproved agents MUST fall back to cold spawn (null).
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'linux',
        env: liveSealed.env,
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: { ...liveSealed.env, ORCA_TERMINAL_HANDLE: 'worker-1' },
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: { ...liveSealed.env, ORCA_BOT_TOOLS_TOKEN: 'bot-secret' },
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: { ...liveSealed.env, ORCA_MCP_TOKEN: 'mcp-secret' },
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: { ...liveSealed.env, ORCA_CHAT_SCRATCH_DIR: 'C:\\scratch\\1' },
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: liveSealed.env,
        envToDelete: liveSealed.envToDelete,
        hasAppBoundGrants: true
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: liveSealed.env,
        envToDelete: liveSealed.envToDelete,
        hasMcpServers: true
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'gemini',
        sharedToolProcess: false,
        platform: 'win32',
        env: liveSealed.env,
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()

    // 3. P0 regression: ORCA_AGENT_SESSION_TOOL_TOKEN & Windows case-insensitive inherited env cleanup.
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: { ...liveSealed.env, ORCA_AGENT_SESSION_TOOL_TOKEN: 'tool-secret' },
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    expect(
      resolveIsolatedAcpStandbyEnv({
        agent: 'antigravity',
        sharedToolProcess: false,
        platform: 'win32',
        env: { ...liveSealed.env, orca_agent_session_tool_token: 'lower-secret' },
        envToDelete: liveSealed.envToDelete
      })
    ).toBeNull()
    const inheritedCaseEnv: NodeJS.ProcessEnv = {
      PATH: 'C:\\Windows\\System32',
      orca_agent_session_tool_token: 'leaked-parent-token',
      Orca_Agent_Session_Id: 'leaked-session'
    }
    const effectiveChild = resolveProviderChildEnv(
      {
        env: prewarmed.env,
        envToDelete: [...prewarmed.envToDelete, ...STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS]
      },
      inheritedCaseEnv,
      'win32'
    )
    expect(effectiveChild.orca_agent_session_tool_token).toBeUndefined()
    expect(effectiveChild.Orca_Agent_Session_Id).toBeUndefined()
    expect(
      hasEffectiveStandbyCredentials(
        {
          env: prewarmed.env,
          envToDelete: [...prewarmed.envToDelete, ...STANDBY_FORBIDDEN_CREDENTIAL_ENV_KEYS]
        },
        inheritedCaseEnv,
        'win32'
      )
    ).toBe(false)
    expect(
      hasEffectiveStandbyCredentials(
        { env: prewarmed.env, envToDelete: [] },
        inheritedCaseEnv,
        'win32'
      )
    ).toBe(true)

    // 4. P0/P1 regression: shared-home launchAccountKey & on-disk binaryFingerprint MUST isolate standby keys.
    const agyAccountAKey = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: isolated!.env,
        envToDelete: isolated!.envToDelete,
        accountHomeKey: accountA,
        launchAccountKey: 'acct-a:1',
        permissionMode: 'ask',
        binaryFingerprint: 'fp-v1'
      },
      'win32'
    )
    const agyAccountBKey = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: isolated!.env,
        envToDelete: isolated!.envToDelete,
        accountHomeKey: accountA,
        launchAccountKey: 'acct-b:1',
        permissionMode: 'ask',
        binaryFingerprint: 'fp-v1'
      },
      'win32'
    )
    const agyUpgradedBinaryKey = buildStandbyLaunchKey(
      {
        kind: 'acp',
        command: 'agy',
        args: ['acp'],
        cwd: join(tmpdir(), 'proj-a'),
        env: isolated!.env,
        envToDelete: isolated!.envToDelete,
        accountHomeKey: accountA,
        launchAccountKey: 'acct-a:1',
        permissionMode: 'ask',
        binaryFingerprint: 'fp-v2'
      },
      'win32'
    )
    expect(agyAccountAKey).not.toBe(agyAccountBKey)
    expect(agyAccountAKey).not.toBe(agyUpgradedBinaryKey)
  })

  it('reports structured miss reasons from takeWithReason (no_slot, kind_mismatch, key_mismatch, aborted, dead_handle, disposed)', async () => {
    const pool = new SingleSlotStandbyPool()
    expect(await pool.takeWithReason('codex:a', 'codex')).toEqual({
      handle: null,
      missReason: 'no_slot'
    })

    await pool.prewarm({
      key: 'codex:a',
      kind: 'codex',
      agent: 'codex',
      create: async () => ({
        value: 'live-codex',
        isAlive: () => true,
        dispose: async () => undefined
      })
    })
    expect(await pool.takeWithReason('codex:a', 'acp')).toEqual({
      handle: null,
      missReason: 'kind_mismatch'
    })

    await pool.prewarm({
      key: 'codex:a',
      kind: 'codex',
      agent: 'codex',
      create: async () => ({
        value: 'live-codex',
        isAlive: () => true,
        dispose: async () => undefined
      })
    })
    expect(await pool.takeWithReason('codex:b', 'codex')).toEqual({
      handle: null,
      missReason: 'key_mismatch'
    })

    const aborted = new AbortController()
    aborted.abort()
    expect(await pool.takeWithReason('codex:a', 'codex', aborted.signal)).toEqual({
      handle: null,
      missReason: 'aborted'
    })

    await pool.prewarm({
      key: 'codex:dead',
      kind: 'codex',
      agent: 'codex',
      create: async () => ({
        value: 'dead-codex',
        isAlive: () => false,
        dispose: async () => undefined
      })
    })
    expect(await pool.takeWithReason('codex:dead', 'codex')).toEqual({
      handle: null,
      missReason: 'dead_handle'
    })

    await pool.disposeAll()
    expect(await pool.takeWithReason('codex:a', 'codex')).toEqual({
      handle: null,
      missReason: 'disposed'
    })
  })
})
