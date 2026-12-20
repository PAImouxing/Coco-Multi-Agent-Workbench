import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NATIVE_CHAT_SCRATCH_DIR_ENV } from '../../native-chat/conversation-files/native-chat-visuals-delivery'
import { buildStandbyLaunchKey } from '../../provider-process/standby-launch-key'
import type { ProviderProcessSpawner } from '../../provider-process/provider-process-spawn'
import {
  sealSharedToolProcessChild,
  sealStructuredSessionChildAsync,
  STRUCTURED_CHILD_ENV_TO_DELETE
} from '../../runtime/agent-session/environment/structured-session-child-env'
import { spawnCodexAppServerConnection } from '../app-server/codex-app-server-connection'
import {
  buildCodexAppServerArgs,
  buildCodexBaseLaunchEnv,
  buildCodexInheritedEnvToDelete,
  CODEX_DEFAULT_REASONING_SUMMARY_ARGS,
  resolveCodexHomePath
} from '../structured/launch/codex-structured-launch-spec'
import {
  getCodexTimingSamples,
  getCodexTimingSummary,
  markCodexTurnDispatched,
  recordCodexConnectDone,
  recordCodexFirstFramePublished,
  recordCodexFirstTextDelta,
  recordCodexThreadReady,
  recordCodexTurnAck,
  resetCodexTimingDiagnostics
} from './codex-timing-diagnostics'

function createFakeSpawnImpl(): ProviderProcessSpawner {
  return () => {
    const props: {
      pid: number
      stdin: PassThrough
      stdout: PassThrough
      stderr: PassThrough
      exitCode: number | null
      signalCode: NodeJS.Signals | null
      killed: boolean
      kill: () => boolean
    } = {
      pid: 42424,
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      exitCode: null,
      signalCode: null,
      killed: false,
      kill: () => true
    }
    const child = Object.assign(new EventEmitter(), props)
    child.kill = () => {
      if (!child.killed) {
        child.killed = true
        child.exitCode = 0
        queueMicrotask(() => {
          child.stdout.end()
          child.stderr.end()
          child.emit('exit', 0, null)
          child.emit('close', 0, null)
        })
      }
      return true
    }
    queueMicrotask(() => {
      child.emit('spawn')
    })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline unit test double implementing the ChildProcess surface used by standby prewarm
    return child as unknown as ChildProcess
  }
}

describe('codex structured launch spec & standby key parity', () => {
  it('produces identical win32 standby keys between prewarm and live direct chat with and without visuals', async () => {
    const command = 'C:\\Tools\\codex.exe'
    const cwd = 'C:\\Users\\demo\\project'
    const baseEnvironment: Record<string, string | undefined> = {
      PATH: 'C:\\Windows\\System32',
      USERPROFILE: 'C:\\Users\\demo',
      UNUSED_VAR: undefined
    }
    const accountHomePath = 'C:\\Users\\demo\\.codex-work'
    const codexHome = resolveCodexHomePath(accountHomePath, baseEnvironment)
    expect(codexHome).toBe(accountHomePath)

    const { args: prewarmArgs } = await buildCodexAppServerArgs({
      prefixArgs: [],
      codexHome,
      rawLaunchArgs: ['--model', 'gpt-5-codex']
    })
    const prewarmBaseEnv = buildCodexBaseLaunchEnv({
      environment: baseEnvironment,
      accountHomePath
    })
    const prewarmSealed = sealSharedToolProcessChild(
      prewarmBaseEnv,
      buildCodexInheritedEnvToDelete({ hasVisuals: false })
    )
    const prewarmKey = buildStandbyLaunchKey(
      {
        kind: 'codex',
        command,
        args: prewarmArgs,
        cwd,
        env: prewarmSealed.env,
        envToDelete: prewarmSealed.envToDelete
      },
      'win32'
    )

    for (const hasVisuals of [false, true]) {
      const { args: liveArgs } = await buildCodexAppServerArgs({
        prefixArgs: [],
        codexHome,
        rawLaunchArgs: ['--model', 'gpt-5-codex']
      })
      const liveBaseEnv = buildCodexBaseLaunchEnv({
        environment: baseEnvironment,
        accountHomePath
      })
      const liveEnv = hasVisuals
        ? { ...liveBaseEnv, [NATIVE_CHAT_SCRATCH_DIR_ENV]: 'C:\\Users\\demo\\scratch\\chat-1' }
        : liveBaseEnv
      const liveSealed = await sealStructuredSessionChildAsync({
        sessionId: 'session-direct-1',
        spawnToken: 'spawn-token-1',
        env: liveEnv,
        inheritedEnvToDelete: [
          ...STRUCTURED_CHILD_ENV_TO_DELETE,
          ...buildCodexInheritedEnvToDelete({ hasVisuals, keepKeys: [] })
        ]
      })
      const liveKey = buildStandbyLaunchKey(
        {
          kind: 'codex',
          command,
          args: liveArgs,
          cwd,
          env: liveSealed.env,
          envToDelete: liveSealed.envToDelete
        },
        'win32'
      )
      expect(liveKey).toBe(prewarmKey)
    }

    const diffHomeKey = buildStandbyLaunchKey(
      {
        kind: 'codex',
        command,
        args: prewarmArgs,
        cwd,
        env: { ...prewarmSealed.env, CODEX_HOME: 'C:\\Users\\demo\\.codex-other' },
        envToDelete: prewarmSealed.envToDelete
      },
      'win32'
    )
    expect(diffHomeKey).not.toBe(prewarmKey)

    const diffArgsKey = buildStandbyLaunchKey(
      {
        kind: 'codex',
        command,
        args: [...prewarmArgs, '--profile', 'fast'],
        cwd,
        env: prewarmSealed.env,
        envToDelete: prewarmSealed.envToDelete
      },
      'win32'
    )
    expect(diffArgsKey).not.toBe(prewarmKey)

    const diffCwdKey = buildStandbyLaunchKey(
      {
        kind: 'codex',
        command,
        args: prewarmArgs,
        cwd: 'C:\\Users\\demo\\other-project',
        env: prewarmSealed.env,
        envToDelete: prewarmSealed.envToDelete
      },
      'win32'
    )
    expect(diffCwdKey).not.toBe(prewarmKey)

    const terminalHandleKey = buildStandbyLaunchKey(
      {
        kind: 'codex',
        command,
        args: prewarmArgs,
        cwd,
        env: { ...prewarmSealed.env, ORCA_TERMINAL_HANDLE: 'worker-handle-1' },
        envToDelete: prewarmSealed.envToDelete
      },
      'win32'
    )
    expect(terminalHandleKey).not.toBe(prewarmKey)
  })

  it('enables live reasoning summary by default before user args so explicit user overrides win', async () => {
    const { args } = await buildCodexAppServerArgs({
      prefixArgs: ['--prefix'],
      codexHome: 'C:\\Users\\demo\\.codex-empty',
      rawLaunchArgs: ['-c', 'model_reasoning_summary="none"', '--model', 'gpt-5-codex']
    })

    const defaultIndex = args.indexOf(CODEX_DEFAULT_REASONING_SUMMARY_ARGS[1]!)
    const userOverrideIndex = args.indexOf('model_reasoning_summary="none"')
    expect(defaultIndex).toBeGreaterThan(0)
    expect(args[defaultIndex - 1]).toBe('-c')
    expect(userOverrideIndex).toBeGreaterThan(defaultIndex)
    expect(args.at(-1)).toBe('app-server')
  })
})

describe('codex timing diagnostics lifecycle', () => {
  beforeEach(() => {
    resetCodexTimingDiagnostics()
  })

  afterEach(() => {
    resetCodexTimingDiagnostics()
  })

  it('records full turn lifecycle once per turn, resets on next turn, computes percentiles, and omits sensitive fields', () => {
    recordCodexConnectDone({
      sessionId: 'sess-1',
      path: 'standby_hit',
      connectMs: 12,
      now: 1000
    })
    recordCodexThreadReady({
      sessionId: 'sess-1',
      initializeMs: 2,
      threadOpenMs: 80,
      openTotalMs: 95,
      resumed: false,
      keptRunning: false,
      now: 1095
    })
    markCodexTurnDispatched({
      sessionId: 'sess-1',
      via: 'start',
      dispatchedAt: 1200
    })
    recordCodexTurnAck({
      sessionId: 'sess-1',
      via: 'start',
      dispatchMs: 15,
      now: 1215
    })

    // First delta records once; subsequent deltas in the same turn are ignored.
    expect(
      recordCodexFirstTextDelta({
        sessionId: 'sess-1',
        deltaMethod: 'item/agentMessage/delta',
        now: 1500
      })
    ).toBe(true)
    recordCodexFirstFramePublished({ sessionId: 'sess-1', now: 1506 })

    expect(
      recordCodexFirstTextDelta({
        sessionId: 'sess-1',
        deltaMethod: 'item/agentMessage/delta',
        now: 1540
      })
    ).toBe(false)
    expect(
      recordCodexFirstTextDelta({
        sessionId: 'sess-1',
        deltaMethod: 'item/plan/delta',
        now: 1580
      })
    ).toBe(false)
    // Calling publish again without a new pending first delta is a no-op.
    recordCodexFirstFramePublished({ sessionId: 'sess-1', now: 1585 })

    // A second turn on the same session records a fresh first_text_delta + first_frame_published pair.
    markCodexTurnDispatched({
      sessionId: 'sess-1',
      via: 'steer',
      dispatchedAt: 2000
    })
    expect(
      recordCodexFirstTextDelta({
        sessionId: 'sess-1',
        deltaMethod: 'item/plan/delta',
        now: 2120
      })
    ).toBe(true)
    recordCodexFirstFramePublished({ sessionId: 'sess-1', now: 2124 })

    // Second session on direct_spawn to verify percentile & path breakdown.
    recordCodexConnectDone({
      sessionId: 'sess-2',
      path: 'direct_spawn',
      connectMs: 420,
      now: 3000
    })
    recordCodexThreadReady({
      sessionId: 'sess-2',
      initializeMs: 45,
      threadOpenMs: 240,
      openTotalMs: 310,
      resumed: true,
      keptRunning: false,
      now: 3310
    })

    const samples = getCodexTimingSamples()
    const firstDeltas = samples.filter((s) => s.stage === 'first_text_delta')
    const firstFrames = samples.filter((s) => s.stage === 'first_frame_published')
    expect(firstDeltas).toHaveLength(2)
    expect(firstFrames).toHaveLength(2)
    expect(firstDeltas[0]?.sinceDispatchMs).toBe(300)
    expect(firstDeltas[1]?.sinceDispatchMs).toBe(120)
    expect(firstFrames[0]?.publishMs).toBe(6)
    expect(firstFrames[1]?.publishMs).toBe(4)

    const summary = getCodexTimingSummary()
    expect(summary.count).toBe(samples.length)
    expect(summary.connectMsP50).toBe(12)
    expect(summary.connectMsP95).toBe(420)
    expect(summary.threadOpenMsP50).toBe(80)
    expect(summary.threadOpenMsP95).toBe(240)
    expect(summary.firstDeltaMsP50).toBe(120)
    expect(summary.firstDeltaMsP95).toBe(300)
    expect(summary.byPath).toEqual({
      relay_reattach: 0,
      relay_spawn: 0,
      standby_hit: 1,
      direct_spawn: 1
    })

    const allowedKeys = new Set([
      'timestamp',
      'sessionId',
      'stage',
      'path',
      'connectMs',
      'initializeMs',
      'threadOpenMs',
      'openTotalMs',
      'resumed',
      'keptRunning',
      'via',
      'dispatchMs',
      'sinceDispatchMs',
      'sinceConnectMs',
      'sinceThreadReadyMs',
      'publishMs',
      'deltaMethod'
    ])
    for (const sample of samples) {
      for (const key of Object.keys(sample)) {
        expect(allowedKeys.has(key)).toBe(true)
      }
    }
  })
})

describe('codex app-server direct_spawn P0 boundary & timing metadata', () => {
  beforeEach(() => {
    resetCodexTimingDiagnostics()
  })

  afterEach(() => {
    resetCodexTimingDiagnostics()
  })

  it('marks direct_spawn with non-negative connectDurationMs and never mislabels allowStandby: false as standby_hit', async () => {
    const connection = await spawnCodexAppServerConnection(
      {
        command: 'fake-codex',
        args: ['app-server'],
        cwd: process.cwd(),
        env: {}
      },
      {},
      createFakeSpawnImpl(),
      { allowStandby: false }
    )
    try {
      expect(connection.launchPath).toBe('direct_spawn')
      expect(connection.launchPath).not.toBe('standby_hit')
      expect(typeof connection.connectDurationMs).toBe('number')
      expect(connection.connectDurationMs).toBeGreaterThanOrEqual(0)

      const connectSamples = getCodexTimingSamples().filter((s) => s.stage === 'connect_done')
      expect(connectSamples).toHaveLength(1)
      expect(connectSamples[0]?.path).toBe('direct_spawn')
      expect(connectSamples[0]?.connectMs).toBeGreaterThanOrEqual(0)
    } finally {
      await connection.close()
    }
  })
})
