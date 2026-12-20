import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopBridgeEvent
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  computeGeminiBridgeTextDigest,
  GeminiDesktopBridgeEngine
} from './coco-gemini-bridge-engine'
import { computeNormalizedBridgeDigest } from './coco-gemini-bridge-preconditions'
import { acquireBridgeLockFile } from './coco-gemini-bridge-state-schema'
import { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import {
  NativeGeminiDesktopBridgeTransport,
  type BridgeInvokeSendOnceResult,
  type BridgePollReplyResult,
  type BridgePrepareWriteResult,
  type BridgeProbePayload,
  type BridgeStopResult,
  type GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

const spawnProcessMock = vi.hoisted(() => vi.fn())
vi.mock('@orca/process-host', () => ({
  spawnProcess: spawnProcessMock
}))

const tempDirs: string[] = []

async function createUserDataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-bridge-hardening-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  spawnProcessMock.mockReset()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

function makeProbe(overrides: Partial<BridgeProbePayload> = {}): BridgeProbePayload {
  return {
    ok: true,
    window_found: true,
    multiple_windows: false,
    pid: 5150,
    process_instance_id: '5150:133000000000000001',
    executable_path: 'C:\\Users\\demo\\AppData\\Local\\Programs\\Gemini\\app-1.2.3\\Gemini.exe',
    is_app_executable: true,
    signature_valid: true,
    signature_subject: 'CN=Google LLC',
    signature_error: '',
    minimized: false,
    cloaked: 2,
    virtual_desktop_checked: true,
    on_current_virtual_desktop: false,
    isolated_other_desktop: true,
    editor_found: true,
    editor_empty: true,
    editor_placeholder: 'Ask Gemini',
    chat_button_state: 'on',
    task_button_state: 'off',
    in_chat_mode: true,
    busy: false,
    send_button_ready: false,
    has_confirm_card: false,
    safety_state: 'ok',
    safety_reason: '',
    transcript_fingerprint: 'fp-base-001',
    gemini_memory_mb: 320,
    process_count: 4,
    ...overrides
  }
}

function makeTransport(overrides?: {
  probe?: () => Promise<BridgeProbePayload>
  prepareAndWrite?: (params: {
    text: string
    expectedProcessInstanceId?: string
    expectedTranscriptFingerprint?: string
  }) => Promise<BridgePrepareWriteResult>
  invokeSendOnce?: (params: {
    expectedProcessInstanceId: string
    expectedTranscriptFingerprint: string
    expectedTextDigest: string
  }) => Promise<BridgeInvokeSendOnceResult>
  clearEditor?: (params: {
    expectedProcessInstanceId: string
    expectedTranscriptFingerprint: string
    expectedTextDigest: string
  }) => Promise<{ ok: boolean }>
  pollReply?: (params?: {
    expectedProcessInstanceId?: string
    baselineFingerprint?: string
    expectedPrompt?: string
  }) => Promise<BridgePollReplyResult>
  stopGeneration?: (params?: {
    expectedProcessInstanceId?: string
    expectedPrompt?: string
  }) => Promise<BridgeStopResult>
}) {
  const probeMock = vi.fn(overrides?.probe ?? (async () => makeProbe()))
  const prepareMock = vi.fn(
    overrides?.prepareAndWrite ??
      (async ({ text }) => ({
        ok: true as const,
        baseline_fingerprint: 'fp-base-001',
        process_instance_id: '5150:133000000000000001',
        editor_readback_len: text.trim().length,
        send_button_ready: true,
        foreground_unchanged: true
      }))
  )
  const invokeMock = vi.fn(
    overrides?.invokeSendOnce ??
      (async () => ({
        ok: true as const,
        invoke_state: 'confirmed' as const,
        process_instance_id: '5150:133000000000000001',
        foreground_unchanged: true
      }))
  )
  const clearMock = vi.fn(overrides?.clearEditor ?? (async () => ({ ok: true })))
  const pollMock = vi.fn(
    overrides?.pollReply ??
      (async () => ({
        ok: true,
        window_found: true,
        multiple_windows: false,
        minimized: false,
        isolated_other_desktop: true,
        process_instance_id: '5150:133000000000000001',
        busy: false,
        has_confirm_card: false,
        safety_state: 'ok' as const,
        safety_reason: '',
        transcript_fingerprint: 'fp-turn-next',
        prompt_observed: true,
        session_switched: false,
        reply_text: '新回复内容',
        text_length: 100
      }))
  )
  const stopMock = vi.fn(
    overrides?.stopGeneration ??
      (async () => ({
        ok: true,
        stopped: true,
        process_instance_id: '5150:133000000000000001',
        transcript_fingerprint: 'fp-stopped-anchor',
        reply_text: '半截已停止回复',
        prompt_observed: true
      }))
  )
  const transport: GeminiDesktopBridgeTransport = {
    verifyBinary: async () => ({
      ok: true,
      status: 'ready',
      binDir: 'C:\\fake',
      binaryPath: 'C:\\fake\\coco-gemini-bridge.exe',
      manifestPath: 'C:\\fake\\coco-gemini-bridge.sha256.json',
      dotnetRuntimePath: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319',
      verifiedFiles: { 'coco-gemini-bridge.exe': 'a'.repeat(64) }
    }),
    probe: probeMock,
    prepareAndWrite: prepareMock,
    invokeSendOnce: invokeMock,
    clearEditor: clearMock,
    pollReply: pollMock,
    stopGeneration: stopMock
  }
  return { transport, probeMock, prepareMock, invokeMock, clearMock, pollMock, stopMock }
}

function issueToken(
  engine: GeminiDesktopBridgeEngine,
  sessionId: string,
  text: string,
  senderId?: number
): string {
  const issued = engine.issueHumanGestureToken({
    sessionId,
    textDigest: computeGeminiBridgeTextDigest(text),
    windowVisible: true,
    ...(senderId !== undefined ? { senderId } : {})
  })
  if (!issued.ok) {
    throw new Error(issued.message)
  }
  return issued.token
}

async function waitFor<T>(fn: () => T | undefined, timeoutMs = 1500): Promise<T> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const val = fn()
    if (val !== undefined) {
      return val
    }
    await new Promise((r) => setTimeout(r, 15))
  }
  throw new Error('Timed out waiting for condition')
}

describe('Wave 2B P0/P1 安全加固全覆盖回归测试', () => {
  it('P0#1 & #2: editor_not_empty 拒绝绝不清空草稿；not_invoked 与点击均强绑定三元组', async () => {
    const userDataDir = await createUserDataDir()
    const fake1 = makeTransport({
      prepareAndWrite: async () => ({
        ok: false,
        code: 'editor_not_empty',
        error: 'Editor already has user draft'
      })
    })
    const engine1 = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake1.transport,
      pollIntervalMs: 10
    })
    await engine1.acceptConsent()
    const res1 = await engine1.sendMessage({
      sessionId: 's-p0-1',
      text: 'hello',
      gestureToken: issueToken(engine1, 's-p0-1', 'hello'),
      windowVisible: true
    })
    expect(res1.ok).toBe(false)
    expect(fake1.clearMock).not.toHaveBeenCalled()
    expect(fake1.invokeMock).not.toHaveBeenCalled()

    const fake2 = makeTransport({
      invokeSendOnce: async () => ({
        ok: false,
        code: 'send_button_unavailable',
        invoke_state: 'not_invoked',
        error: 'button disabled'
      })
    })
    const engine2 = new GeminiDesktopBridgeEngine({
      userDataDir: await createUserDataDir(),
      platform: 'win32',
      transport: fake2.transport,
      pollIntervalMs: 10
    })
    await engine2.acceptConsent()
    const text = 'line1\r\nline2 '
    const expectedBinding = {
      expectedProcessInstanceId: '5150:133000000000000001',
      expectedTranscriptFingerprint: 'fp-base-001',
      expectedTextDigest: computeNormalizedBridgeDigest(text)
    }
    const res2 = await engine2.sendMessage({
      sessionId: 's-p0-2',
      text,
      gestureToken: issueToken(engine2, 's-p0-2', text),
      windowVisible: true
    })
    expect(res2.ok).toBe(false)
    expect(fake2.invokeMock).toHaveBeenCalledWith(expectedBinding)
    expect(fake2.clearMock).toHaveBeenCalledWith(expectedBinding)
  })

  it('P0#3: 最小化/编辑框消失/非对话模式/验证码异常触发立即持久化熔断', async () => {
    const cases: { probe: Partial<BridgeProbePayload>; expectedReason: string }[] = [
      { probe: { minimized: true }, expectedReason: 'minimized' },
      { probe: { editor_found: false }, expectedReason: 'ui_changed' },
      { probe: { in_chat_mode: false }, expectedReason: 'ui_changed' },
      { probe: { safety_state: 'captcha', safety_reason: 'reCAPTCHA' }, expectedReason: 'captcha' }
    ]
    for (const tc of cases) {
      const userDataDir = await createUserDataDir()
      const fake = makeTransport({ probe: async () => makeProbe(tc.probe) })
      const engine = new GeminiDesktopBridgeEngine({
        userDataDir,
        platform: 'win32',
        transport: fake.transport
      })
      await engine.acceptConsent()
      const res = await engine.sendMessage({
        sessionId: 's-p0-3',
        text: 'probe test',
        gestureToken: issueToken(engine, 's-p0-3', 'probe test'),
        windowVisible: true
      })
      expect(res.ok).toBe(false)
      const persisted = JSON.parse(
        await readFile(join(userDataDir, 'coco-gemini-desktop-bridge.json'), 'utf8')
      )
      expect(persisted.circuit.tripped).toBe(true)
      expect(persisted.circuit.reasonCode).toBe(tc.expectedReason)
    }
  })

  it('P0#4: 令牌强绑定 senderId，跨窗口不可复用', async () => {
    const userDataDir = await createUserDataDir()
    const fake = makeTransport()
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport
    })
    await engine.acceptConsent()
    const token = issueToken(engine, 's-sender', 'cross window', 101)
    const rejected = await engine.sendMessage({
      sessionId: 's-sender',
      text: 'cross window',
      gestureToken: token,
      windowVisible: true,
      senderId: 202
    })
    expect(rejected.ok).toBe(false)
    if (!rejected.ok) {
      expect(rejected.code).toBe('gesture_token_invalid')
    }
    expect(fake.invokeMock).not.toHaveBeenCalled()
  })

  it('P0#5: 准备写入期间撤销授权或删除会话均在点击前中止并回滚', async () => {
    for (const action of ['revoke', 'discard'] as const) {
      const userDataDir = await createUserDataDir()
      let releasePrepare!: () => void
      const prepareEntered = new Promise<void>((resolve) => {
        releasePrepare = resolve
      })
      let finishPrepare!: () => void
      const prepareGate = new Promise<void>((resolve) => {
        finishPrepare = resolve
      })
      const fake = makeTransport({
        prepareAndWrite: async ({ text }) => {
          releasePrepare()
          await prepareGate
          return {
            ok: true,
            baseline_fingerprint: 'fp-base-001',
            process_instance_id: '5150:133000000000000001',
            editor_readback_len: text.length,
            send_button_ready: true,
            foreground_unchanged: true
          }
        }
      })
      const engine = new GeminiDesktopBridgeEngine({
        userDataDir,
        platform: 'win32',
        transport: fake.transport
      })
      await engine.acceptConsent()
      const sendPromise = engine.sendMessage({
        sessionId: 's-p0-5',
        text: 'abort before click',
        gestureToken: issueToken(engine, 's-p0-5', 'abort before click'),
        windowVisible: true
      })
      await prepareEntered
      if (action === 'revoke') {
        await engine.revokeConsent()
      } else {
        engine.cancelSessionWait('s-p0-5')
      }
      finishPrepare()
      const res = await sendPromise
      expect(res.ok).toBe(false)
      expect(fake.invokeMock).not.toHaveBeenCalled()
      expect(fake.clearMock).toHaveBeenCalledTimes(1)
    }
  })

  it('P0#6: 轮询拒绝基线未变旧答案，同进程切换对话立即冻结不更新锚点', async () => {
    const userDataDir = await createUserDataDir()
    let pollCalls = 0
    const events: GeminiDesktopBridgeEvent[] = []
    const fake = makeTransport({
      pollReply: async () => {
        pollCalls += 1
        if (pollCalls <= 2) {
          // Baseline fingerprint unchanged -> old answer must never be accepted.
          return {
            ok: true,
            window_found: true,
            multiple_windows: false,
            minimized: false,
            isolated_other_desktop: true,
            process_instance_id: '5150:133000000000000001',
            busy: false,
            has_confirm_card: false,
            safety_state: 'ok',
            safety_reason: '',
            transcript_fingerprint: 'fp-base-001',
            prompt_observed: false,
            session_switched: false,
            reply_text: '上一轮旧答案',
            text_length: 80
          }
        }
        // Same process switched to another conversation.
        return {
          ok: true,
          window_found: true,
          multiple_windows: false,
          minimized: false,
          isolated_other_desktop: true,
          process_instance_id: '5150:133000000000000001',
          busy: false,
          has_confirm_card: false,
          safety_state: 'ok',
          safety_reason: '',
          transcript_fingerprint: 'fp-other-chat',
          prompt_observed: false,
          session_switched: true,
          reply_text: '其他对话的泄露答案',
          text_length: 90
        }
      }
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      pollIntervalMs: 10,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()
    const res = await engine.sendMessage({
      sessionId: 's-p0-6',
      text: 'new question',
      gestureToken: issueToken(engine, 's-p0-6', 'new question'),
      windowVisible: true
    })
    expect(res.ok).toBe(true)
    await waitFor(() => events.find((e) => e.type === 'session_frozen'))
    expect(events.some((e) => e.type === 'reply_chunk' || e.type === 'completed')).toBe(false)
    expect(engine.getSessionAnchor('s-p0-6')?.transcriptFingerprint).toBe('fp-base-001')
    const status = await engine.getStatus()
    expect(status.frozenSessions?.['s-p0-6']).toBeTruthy()
    expect(status.unknownSendSessionIds).toContain('s-p0-6')
  })

  it('P0#7: 主进程锚点最高优先级禁覆盖，且冻结状态跨重启持久生效', async () => {
    const userDataDir = await createUserDataDir()
    const fake = makeTransport()
    const engine1 = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport
    })
    await engine1.acceptConsent()
    engine1.setSessionAnchor('s-p0-7', {
      processInstanceId: '5150:133000000000000001',
      transcriptFingerprint: 'fp-trusted-main',
      boundAt: 100
    })

    const tampered = await engine1.sendMessage({
      sessionId: 's-p0-7',
      text: 'try override',
      gestureToken: issueToken(engine1, 's-p0-7', 'try override'),
      windowVisible: true,
      expectedAnchor: {
        processInstanceId: '5150:133000000000000001',
        transcriptFingerprint: 'fp-tampered-renderer',
        boundAt: 200
      }
    })
    expect(tampered.ok).toBe(false)
    if (!tampered.ok) {
      expect(tampered.code).toBe('session_anchor_mismatch')
      expect(tampered.sessionFrozen).toBe(true)
    }

    // Restart with a fresh engine instance: frozen state must persist and block further sends.
    const engine2 = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport
    })
    const afterRestart = await engine2.sendMessage({
      sessionId: 's-p0-7',
      text: 'after restart',
      gestureToken: issueToken(engine2, 's-p0-7', 'after restart'),
      windowVisible: true
    })
    expect(afterRestart.ok).toBe(false)
    if (!afterRestart.ok) {
      expect(afterRestart.code).toBe('session_anchor_mismatch')
      expect(afterRestart.sessionFrozen).toBe(true)
    }
    expect(fake.invokeMock).not.toHaveBeenCalled()
  })

  it('P1#8: 跨进程原子锁互斥且拿锁后强制重载最新配额与冷却', async () => {
    const userDataDir = await createUserDataDir()
    const lockPath = join(userDataDir, 'coco-gemini-desktop-bridge.lock')
    const [got1, got2] = await Promise.all([
      acquireBridgeLockFile({ lockPath, processId: 1111, now: 10_000, isPidAlive: () => true }),
      acquireBridgeLockFile({ lockPath, processId: 2222, now: 10_000, isPidAlive: () => true })
    ])
    expect([got1, got2].filter(Boolean)).toHaveLength(1)
    await rm(lockPath, { force: true })

    const sharedNow = 1_750_000_000_000
    const eventsA: GeminiDesktopBridgeEvent[] = []
    const storeA = new GeminiDesktopBridgeStore({
      userDataDir,
      processId: 3001,
      isPidAlive: () => true
    })
    const storeB = new GeminiDesktopBridgeStore({
      userDataDir,
      processId: 3002,
      isPidAlive: () => true
    })
    const engineA = new GeminiDesktopBridgeEngine({
      userDataDir,
      store: storeA,
      platform: 'win32',
      transport: makeTransport().transport,
      now: () => sharedNow,
      pollIntervalMs: 5,
      onEvent: (ev) => eventsA.push(ev)
    })
    const engineB = new GeminiDesktopBridgeEngine({
      userDataDir,
      store: storeB,
      platform: 'win32',
      transport: makeTransport().transport,
      now: () => sharedNow,
      pollIntervalMs: 5
    })
    await engineA.acceptConsent()
    // Engine B caches stale state with 0 sends before A sends.
    await engineB.getStatus()
    const resA = await engineA.sendMessage({
      sessionId: 's-a',
      text: 'from A',
      gestureToken: issueToken(engineA, 's-a', 'from A'),
      windowVisible: true
    })
    expect(resA.ok).toBe(true)
    await waitFor(() => eventsA.find((e) => e.type === 'completed'))

    const resB = await engineB.sendMessage({
      sessionId: 's-b',
      text: 'from B immediately',
      gestureToken: issueToken(engineB, 's-b', 'from B immediately'),
      windowVisible: true
    })
    expect(resB.ok).toBe(false)
    if (!resB.ok) {
      expect(resB.code).toBe('cooldown_active')
    }
  })

  it('P1#9: streaming 遗留 WAL 重启标未知并熔断；轮询抛错同样标未知并保配额', async () => {
    const userDataDir = await createUserDataDir()
    await writeFile(
      join(userDataDir, 'coco-gemini-desktop-bridge.json'),
      JSON.stringify({
        schemaVersion: 1,
        consent: { accepted: true, version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION, acceptedAt: 1 },
        sendTimestamps: [1_750_000_000_000],
        circuit: { tripped: false },
        activeWal: {
          requestId: 'req-crashed-stream',
          sessionId: 's-crashed-stream',
          textDigest: 'd'.repeat(64),
          processInstanceId: '5150:1',
          baselineFingerprint: 'fp-1',
          startedAt: 1_750_000_000_000,
          status: 'streaming'
        },
        unknownSendSessionIds: [],
        sessionAnchors: {},
        frozenSessions: {}
      }),
      'utf8'
    )
    const recoveredEngine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: makeTransport().transport,
      now: () => 1_750_000_005_000
    })
    const statusAfterCrash = await recoveredEngine.getStatus()
    expect(statusAfterCrash.circuit.tripped).toBe(true)
    expect(statusAfterCrash.circuit.reasonCode).toBe('unknown_send_result')
    expect(statusAfterCrash.unknownSendSessionIds).toContain('s-crashed-stream')

    const dir2 = await createUserDataDir()
    const events: GeminiDesktopBridgeEvent[] = []
    const engine2 = new GeminiDesktopBridgeEngine({
      userDataDir: dir2,
      platform: 'win32',
      transport: makeTransport({
        pollReply: async () => {
          throw new Error('pipe disconnected')
        }
      }).transport,
      pollIntervalMs: 5,
      onEvent: (ev) => events.push(ev)
    })
    await engine2.acceptConsent()
    const sent = await engine2.sendMessage({
      sessionId: 's-poll-err',
      text: 'poll throws',
      gestureToken: issueToken(engine2, 's-poll-err', 'poll throws'),
      windowVisible: true
    })
    expect(sent.ok).toBe(true)
    await waitFor(() => events.find((e) => e.type === 'send_unknown'))
    const status2 = await engine2.getStatus()
    expect(status2.unknownSendSessionIds).toContain('s-poll-err')
    expect(status2.quota.dailyUsed).toBe(1)
    expect(status2.circuit.tripped).toBe(true)
  })

  it('P1#10: 点击成功后落盘失败统一转未知结果、启内存应急锁且不死锁', async () => {
    const userDataDir = await createUserDataDir()
    const store = new GeminiDesktopBridgeStore({ userDataDir })
    vi.spyOn(store, 'updateWalStatus').mockRejectedValueOnce(new Error('ENOSPC: disk full'))
    const events: GeminiDesktopBridgeEvent[] = []
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      store,
      platform: 'win32',
      transport: makeTransport().transport,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()
    const res = await engine.sendMessage({
      sessionId: 's-disk-full',
      text: 'disk full after click',
      gestureToken: issueToken(engine, 's-disk-full', 'disk full after click'),
      windowVisible: true
    })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('unknown_send_result')
      expect(res.unknownSendResult).toBe(true)
      expect(res.preserveDraft).toBe(false)
    }
    expect(events.some((e) => e.type === 'send_unknown')).toBe(true)
    const status = await engine.getStatus()
    expect(status.quota.inFlight).toBe(false)
    expect(status.circuit.tripped).toBe(true)
  })

  it('P1#13: stopGeneration 竞态下无空引用且正常停止后持久化新锚点仅发一次终态', async () => {
    const userDataDir = await createUserDataDir()
    let releaseStop!: () => void
    const stopGate = new Promise<void>((r) => {
      releaseStop = r
    })
    const events: GeminiDesktopBridgeEvent[] = []
    const fake = makeTransport({
      pollReply: async () => ({
        ok: true,
        window_found: true,
        multiple_windows: false,
        minimized: false,
        isolated_other_desktop: true,
        process_instance_id: '5150:133000000000000001',
        busy: true,
        has_confirm_card: false,
        safety_state: 'ok',
        safety_reason: '',
        transcript_fingerprint: 'fp-streaming-mid',
        prompt_observed: true,
        session_switched: false,
        reply_text: '生成一半',
        text_length: 120
      }),
      stopGeneration: async () => {
        await stopGate
        return {
          ok: true,
          stopped: true,
          process_instance_id: '5150:133000000000000001',
          transcript_fingerprint: 'fp-after-stop-999',
          reply_text: '生成一半（已停）',
          prompt_observed: true
        }
      }
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      pollIntervalMs: 10,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()
    const sent = await engine.sendMessage({
      sessionId: 's-stop',
      text: 'stop me',
      gestureToken: issueToken(engine, 's-stop', 'stop me'),
      windowVisible: true
    })
    expect(sent.ok).toBe(true)
    await waitFor(() => events.find((e) => e.type === 'reply_chunk'))

    const stopPromise = engine.stopGeneration('s-stop')
    releaseStop()
    await expect(stopPromise).resolves.toEqual({ ok: true, stopped: true })
    const stoppedEv = await waitFor(() => events.find((e) => e.type === 'stopped'))
    expect(stoppedEv.type === 'stopped' && stoppedEv.anchor?.transcriptFingerprint).toBe(
      'fp-after-stop-999'
    )
    expect(engine.getSessionAnchor('s-stop')?.transcriptFingerprint).toBe('fp-after-stop-999')
    expect(events.filter((e) => e.type === 'stopped' || e.type === 'completed')).toHaveLength(1)
    expect(fake.stopMock).toHaveBeenCalledWith({
      expectedProcessInstanceId: '5150:133000000000000001',
      baselineFingerprint: 'fp-base-001',
      expectedPrompt: 'stop me'
    })
  })

  it('R1 P0#1: stopGeneration 遇到会话切换或归属不明时放弃点击停止、冻结会话并终止本地等待', async () => {
    const userDataDir = await createUserDataDir()
    const events: GeminiDesktopBridgeEvent[] = []
    const fake = makeTransport({
      pollReply: async () => ({
        ok: true,
        window_found: true,
        multiple_windows: false,
        minimized: false,
        isolated_other_desktop: true,
        process_instance_id: '5150:133000000000000001',
        busy: true,
        has_confirm_card: false,
        safety_state: 'ok',
        safety_reason: '',
        transcript_fingerprint: 'fp-stream-p0-1',
        prompt_observed: true,
        session_switched: false,
        reply_text: '部分内容',
        text_length: 40
      }),
      stopGeneration: async () => ({
        ok: true,
        had_stop_button: true,
        stopped: false,
        session_switched: true,
        prompt_observed: false,
        transcript_fingerprint: 'fp-switched-other'
      })
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      pollIntervalMs: 10,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()
    const sent = await engine.sendMessage({
      sessionId: 's-stop-switched',
      text: 'stop safely',
      gestureToken: issueToken(engine, 's-stop-switched', 'stop safely'),
      windowVisible: true
    })
    expect(sent.ok).toBe(true)
    await waitFor(() => events.find((e) => e.type === 'reply_chunk'))

    await expect(engine.stopGeneration('s-stop-switched')).resolves.toEqual({
      ok: true,
      stopped: true
    })
    await waitFor(() => events.find((e) => e.type === 'session_frozen'))
    expect(engine.getSessionAnchor('s-stop-switched')?.transcriptFingerprint).toBe('fp-base-001')
    const status = await engine.getStatus()
    expect(status.frozenSessions?.['s-stop-switched']).toBeTruthy()
    expect(status.unknownSendSessionIds).toContain('s-stop-switched')
    expect(status.quota.inFlight).toBe(false)
  })

  it('R1 P0#2: streaming 阶段撤销授权立刻停止轮询并冻结会话，不误触发 WAL 崩溃熔断', async () => {
    const userDataDir = await createUserDataDir()
    const events: GeminiDesktopBridgeEvent[] = []
    let pollCount = 0
    const fake = makeTransport({
      pollReply: async () => {
        pollCount += 1
        return {
          ok: true,
          window_found: true,
          multiple_windows: false,
          minimized: false,
          isolated_other_desktop: true,
          process_instance_id: '5150:133000000000000001',
          busy: true,
          has_confirm_card: false,
          safety_state: 'ok',
          safety_reason: '',
          transcript_fingerprint: 'fp-streaming-revoke',
          prompt_observed: true,
          session_switched: false,
          reply_text: `chunk-${pollCount}`,
          text_length: 20 + pollCount
        }
      }
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      pollIntervalMs: 15,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()
    const sent = await engine.sendMessage({
      sessionId: 's-revoke-streaming',
      text: 'revoke mid stream',
      gestureToken: issueToken(engine, 's-revoke-streaming', 'revoke mid stream'),
      windowVisible: true
    })
    expect(sent.ok).toBe(true)
    await waitFor(() => events.find((e) => e.type === 'reply_chunk'))

    const afterRevoke = await engine.revokeConsent()
    expect(afterRevoke.consent.accepted).toBe(false)
    const errEv = await waitFor(() =>
      events.find((e) => e.type === 'error' && e.code === 'consent_revoked')
    )
    expect(errEv.type).toBe('error')

    const status = await engine.getStatus()
    expect(status.circuit.tripped).toBe(false)
    expect(status.frozenSessions?.['s-revoke-streaming']).toBeTruthy()
    expect(status.unknownSendSessionIds).not.toContain('s-revoke-streaming')
    expect(status.quota.inFlight).toBe(false)
  })

  it('R1 P1#6: prepareAndWrite 与 invokeSendOnce 返回结构化安全异常码时立即持久化触发 tripCircuit', async () => {
    const dir1 = await createUserDataDir()
    const fake1 = makeTransport({
      prepareAndWrite: async () => ({
        ok: false,
        code: 'captcha',
        error: '检测到验证码校验'
      })
    })
    const engine1 = new GeminiDesktopBridgeEngine({
      userDataDir: dir1,
      platform: 'win32',
      transport: fake1.transport
    })
    await engine1.acceptConsent()
    const r1 = await engine1.sendMessage({
      sessionId: 's-prep-captcha',
      text: 'hi',
      gestureToken: issueToken(engine1, 's-prep-captcha', 'hi'),
      windowVisible: true
    })
    expect(r1.ok).toBe(false)
    const p1 = JSON.parse(await readFile(join(dir1, 'coco-gemini-desktop-bridge.json'), 'utf8'))
    expect(p1.circuit.tripped).toBe(true)
    expect(p1.circuit.reasonCode).toBe('captcha')

    const dir2 = await createUserDataDir()
    const fake2 = makeTransport({
      invokeSendOnce: async () => ({
        ok: false,
        code: 'confirm_card',
        invoke_state: 'not_invoked',
        error: '检测到确认弹窗'
      })
    })
    const engine2 = new GeminiDesktopBridgeEngine({
      userDataDir: dir2,
      platform: 'win32',
      transport: fake2.transport
    })
    await engine2.acceptConsent()
    const r2 = await engine2.sendMessage({
      sessionId: 's-invoke-confirm',
      text: 'hi2',
      gestureToken: issueToken(engine2, 's-invoke-confirm', 'hi2'),
      windowVisible: true
    })
    expect(r2.ok).toBe(false)
    const p2 = JSON.parse(await readFile(join(dir2, 'coco-gemini-desktop-bridge.json'), 'utf8'))
    expect(p2.circuit.tripped).toBe(true)
    expect(p2.circuit.reasonCode).toBe('confirm_card')
  })

  it('P1#14: 子进程 stdin 管道报错被安全收束为 reject，无未处理流崩溃', async () => {
    const fakeChild = Object.assign(new EventEmitter(), {
      stdin: Object.assign(new EventEmitter(), {
        end: vi.fn(function (this: EventEmitter) {
          queueMicrotask(() => this.emit('error', new Error('EPIPE broken pipe')))
        })
      }),
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: vi.fn()
    })
    spawnProcessMock.mockReturnValue(fakeChild)
    const transport = new NativeGeminiDesktopBridgeTransport()
    vi.spyOn(transport, 'verifyBinary').mockResolvedValue({
      ok: true,
      status: 'ready',
      binDir: 'C:\\fake',
      binaryPath: 'C:\\fake\\coco-gemini-bridge.exe',
      manifestPath: 'C:\\fake\\coco-gemini-bridge.sha256.json',
      dotnetRuntimePath: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319',
      verifiedFiles: { 'coco-gemini-bridge.exe': 'b'.repeat(64) }
    })
    await expect(transport.probe()).rejects.toThrow('EPIPE broken pipe')
    expect(fakeChild.kill).toHaveBeenCalled()
  })
})
