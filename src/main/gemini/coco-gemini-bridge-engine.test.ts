import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS,
  GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT,
  GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS,
  GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT,
  GEMINI_DESKTOP_BRIDGE_MAX_CHARS,
  GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT,
  GEMINI_DESKTOP_BRIDGE_WINDOW_MS,
  type GeminiDesktopBridgeEvent
} from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  computeGeminiBridgeTextDigest,
  GeminiDesktopBridgeEngine
} from './coco-gemini-bridge-engine'
import { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgeInvokeSendOnceResult,
  BridgePollReplyResult,
  BridgePrepareWriteResult,
  BridgeProbePayload,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

const tempDirs: string[] = []

async function createUserDataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-bridge-engine-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

function makeHealthyProbe(overrides: Partial<BridgeProbePayload> = {}): BridgeProbePayload {
  return {
    ok: true,
    window_found: true,
    multiple_windows: false,
    pid: 4242,
    process_instance_id: '4242:133000000000000000',
    executable_path: 'C:\\Users\\demo\\AppData\\Local\\Programs\\Gemini\\app-1.2.3\\Gemini.exe',
    is_app_executable: true,
    signature_valid: true,
    signature_subject: 'CN=Google LLC, O=Google LLC, L=Mountain View, S=California, C=US',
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
    transcript_fingerprint: 'fp-baseline-0001',
    gemini_memory_mb: 420.5,
    process_count: 5,
    ...overrides
  }
}

function createFakeTransport(overrides?: {
  probe?: () => Promise<BridgeProbePayload>
  prepareAndWrite?: (params: {
    text: string
    expectedProcessInstanceId?: string
    expectedTranscriptFingerprint?: string
  }) => Promise<BridgePrepareWriteResult>
  invokeSendOnce?: (params: {
    expectedProcessInstanceId?: string
  }) => Promise<BridgeInvokeSendOnceResult>
  clearEditor?: () => Promise<{ ok: boolean }>
  pollReply?: () => Promise<BridgePollReplyResult>
  stopGeneration?: () => Promise<{ ok: boolean; stopped: boolean }>
}) {
  const probeMock = vi.fn(overrides?.probe ?? (async () => makeHealthyProbe()))
  const prepareMock = vi.fn(
    overrides?.prepareAndWrite ??
      (async ({ text }) => ({
        ok: true as const,
        baseline_fingerprint: 'fp-baseline-0001',
        process_instance_id: '4242:133000000000000000',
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
        process_instance_id: '4242:133000000000000000',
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
        process_instance_id: '4242:133000000000000000',
        busy: false,
        has_confirm_card: false,
        safety_state: 'ok' as const,
        safety_reason: '',
        transcript_fingerprint: 'fp-after-reply-0002',
        reply_text: '你好，这是桌面端回复。',
        text_length: 120
      }))
  )
  const stopMock = vi.fn(overrides?.stopGeneration ?? (async () => ({ ok: true, stopped: true })))

  const transport: GeminiDesktopBridgeTransport = {
    verifyBinary: vi.fn(async () => ({
      ok: true as const,
      status: 'ready' as const,
      binDir: 'C:\\Coco\\resources\\bin',
      binaryPath: 'C:\\Coco\\resources\\bin\\coco-gemini-bridge.exe',
      manifestPath: 'C:\\Coco\\resources\\bin\\coco-gemini-bridge.sha256.json',
      dotnetRuntimePath: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\mscorlib.dll',
      verifiedFiles: { 'coco-gemini-bridge.exe': 'a'.repeat(64) }
    })),
    probe: probeMock,
    prepareAndWrite: prepareMock,
    invokeSendOnce: invokeMock,
    clearEditor: clearMock,
    pollReply: pollMock,
    stopGeneration: stopMock
  }

  return { transport, probeMock, prepareMock, invokeMock, clearMock, pollMock, stopMock }
}

function issueToken(engine: GeminiDesktopBridgeEngine, sessionId: string, text: string): string {
  const issued = engine.issueHumanGestureToken({
    sessionId,
    textDigest: computeGeminiBridgeTextDigest(text),
    windowVisible: true
  })
  if (!issued.ok) {
    throw new Error(issued.message)
  }
  return issued.token
}

async function waitForEvent(
  events: GeminiDesktopBridgeEvent[],
  predicate: (event: GeminiDesktopBridgeEvent) => boolean,
  timeoutMs = 1500
): Promise<GeminiDesktopBridgeEvent> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const found = events.find(predicate)
    if (found) {
      return found
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('Timed out waiting for bridge event')
}

describe('coco-gemini-bridge-engine 离线仿真三组测谎仪', () => {
  it('测谎仪组 1：授权版本严格校验/撤销 + 一次性人工手势防重放防篡改 + 7 项体检单项拦停', async () => {
    const userDataDir = await createUserDataDir()
    // 写入缺少 version 与旧版本的脏持久化状态，必须全部拒绝不静默放行
    await writeFile(
      join(userDataDir, 'coco-gemini-desktop-bridge.json'),
      JSON.stringify({
        schemaVersion: 1,
        consent: { accepted: true, version: 'v1.2.29-wave1' },
        sendTimestamps: [],
        circuit: { tripped: false },
        activeWal: null,
        unknownSendSessionIds: []
      }),
      'utf8'
    )

    let currentNow = 1_700_000_000_000
    let probePayload = makeHealthyProbe()
    const fake = createFakeTransport({ probe: async () => probePayload })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow,
      pollIntervalMs: 5
    })

    // 1. 旧版本同意态不可静默沿用
    const statusBefore = await engine.getStatus()
    expect(statusBefore.consent.accepted).toBe(false)
    expect(statusBefore.consent.version).toBe(GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION)
    expect(statusBefore.barState).toBe('unconsented')

    const token1 = issueToken(engine, 'sess-1', 'hello')
    const unconsentedRes = await engine.sendMessage({
      sessionId: 'sess-1',
      text: 'hello',
      gestureToken: token1,
      windowVisible: true
    })
    expect(unconsentedRes.ok).toBe(false)
    if (!unconsentedRes.ok) {
      expect(unconsentedRes.code).toBe('consent_required')
    }

    // 2. 接受升级版授权后，测试不可见窗口、重放、篡改正文、超时与超长字符
    await engine.acceptConsent()
    expect(
      engine.issueHumanGestureToken({
        sessionId: 'sess-1',
        textDigest: computeGeminiBridgeTextDigest('hello'),
        windowVisible: false
      }).ok
    ).toBe(false)

    const tokenForHello = issueToken(engine, 'sess-1', 'hello')
    const tamperedText = await engine.sendMessage({
      sessionId: 'sess-1',
      text: 'hello tampered',
      gestureToken: tokenForHello,
      windowVisible: true
    })
    expect(tamperedText.ok).toBe(false)
    if (!tamperedText.ok) {
      expect(tamperedText.code).toBe('gesture_token_invalid')
    }
    // 同一令牌被尝试消费后立刻作废，即使换回原文也禁止重放
    const replayAttempt = await engine.sendMessage({
      sessionId: 'sess-1',
      text: 'hello',
      gestureToken: tokenForHello,
      windowVisible: true
    })
    expect(replayAttempt.ok).toBe(false)
    if (!replayAttempt.ok) {
      expect(replayAttempt.code).toBe('gesture_token_invalid')
    }

    // 过期令牌拦截
    const expiringToken = issueToken(engine, 'sess-1', 'hello')
    currentNow += GEMINI_DESKTOP_BRIDGE_GESTURE_TTL_MS + 100
    const expiredAttempt = await engine.sendMessage({
      sessionId: 'sess-1',
      text: 'hello',
      gestureToken: expiringToken,
      windowVisible: true
    })
    expect(expiredAttempt.ok).toBe(false)
    if (!expiredAttempt.ok) {
      expect(expiredAttempt.code).toBe('gesture_token_invalid')
    }

    // 超过 8000 字拦截
    const tooLong = 'x'.repeat(GEMINI_DESKTOP_BRIDGE_MAX_CHARS + 1)
    const longRes = await engine.sendMessage({
      sessionId: 'sess-1',
      text: tooLong,
      gestureToken: issueToken(engine, 'sess-1', tooLong),
      windowVisible: true
    })
    expect(longRes.ok).toBe(false)
    if (!longRes.ok) {
      expect(longRes.code).toBe('text_too_long')
    }

    // 3. 7 项体检关键失败用例（固定所有桌面 / 非交互页 / 签名无效 / 确认卡）一律拒绝
    const failingCases: Partial<BridgeProbePayload>[] = [
      { on_current_virtual_desktop: true, isolated_other_desktop: false },
      {
        in_chat_mode: false,
        is_task_mode: false,
        task_button_state: 'off',
        page_view: 'non_chat_page',
        editor_found: false
      },
      { signature_valid: false, signature_error: 'unexpected_signer' },
      { multiple_windows: true },
      { editor_empty: false },
      { has_confirm_card: true, safety_state: 'confirm_card' }
    ]
    for (const override of failingCases) {
      probePayload = makeHealthyProbe(override)
      const report = await engine.runHealthCheck()
      expect(report.allPassed).toBe(false)
      expect(report.items).toHaveLength(7)
    }

    // 3b. 工作模式（1B 放通）体检应全部通过并准确标明 pageView='task'
    probePayload = makeHealthyProbe({
      in_chat_mode: false,
      is_task_mode: true,
      chat_button_state: 'off',
      task_button_state: 'on',
      page_view: 'task'
    })
    const taskModeReport = await engine.runHealthCheck()
    expect(taskModeReport.allPassed).toBe(true)
    expect(taskModeReport.pageView).toBe('task')

    // 4. 撤销授权后立即恢复未授权态，绝不放行
    await engine.revokeConsent()
    probePayload = makeHealthyProbe()
    const afterRevoke = await engine.sendMessage({
      sessionId: 'sess-1',
      text: 'hello',
      gestureToken: issueToken(engine, 'sess-1', 'hello'),
      windowVisible: true
    })
    expect(afterRevoke.ok).toBe(false)
    if (!afterRevoke.ok) {
      expect(afterRevoke.code).toBe('consent_required')
    }
    expect(fake.invokeMock).not.toHaveBeenCalled()
  })

  it('测谎仪组 2：全应用单飞/跨进程锁 + 20s冷却/15小时/40日跨重启持久化 + 重检清熔断不清零配额', async () => {
    const userDataDir = await createUserDataDir()
    let currentNow = 1_700_000_000_000
    let allowPollFinish = false
    const fake = createFakeTransport({
      pollReply: async () => ({
        ok: true,
        window_found: true,
        multiple_windows: false,
        minimized: false,
        isolated_other_desktop: true,
        process_instance_id: '4242:133000000000000000',
        busy: !allowPollFinish,
        has_confirm_card: false,
        safety_state: 'ok',
        safety_reason: '',
        transcript_fingerprint: allowPollFinish ? 'fp-done' : 'fp-baseline-0001',
        reply_text: allowPollFinish ? '完成回复' : '生成中...',
        text_length: 80
      })
    })
    const events: GeminiDesktopBridgeEvent[] = []
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow,
      pollIntervalMs: 10,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()

    // 1. 发起第 1 条后处于生成中，第 2 条并发请求立即拒绝（单飞不排队）
    const res1 = await engine.sendMessage({
      sessionId: 'sess-a',
      text: 'first message',
      gestureToken: issueToken(engine, 'sess-a', 'first message'),
      windowVisible: true
    })
    expect(res1.ok).toBe(true)

    const concurrentRes = await engine.sendMessage({
      sessionId: 'sess-b',
      text: 'second concurrent',
      gestureToken: issueToken(engine, 'sess-b', 'second concurrent'),
      windowVisible: true
    })
    expect(concurrentRes.ok).toBe(false)
    if (!concurrentRes.ok) {
      expect(concurrentRes.code).toBe('single_flight_busy')
    }

    // 放行第 1 条完成
    allowPollFinish = true
    await waitForEvent(events, (ev) => ev.type === 'completed')

    // 2. 2 秒防连点拦截
    const halfCooldown = Math.floor(GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS / 2)
    currentNow += halfCooldown
    const cooldownRes = await engine.sendMessage({
      sessionId: 'sess-b',
      text: 'too soon',
      gestureToken: issueToken(engine, 'sess-b', 'too soon'),
      windowVisible: true
    })
    expect(cooldownRes.ok).toBe(false)
    if (!cooldownRes.ok) {
      expect(cooldownRes.code).toBe('cooldown_active')
    }

    // 3. 模拟重启进程：新 Engine 实例必须保留已用配额与防连点冷却，绝不清零
    const restartedStore = new GeminiDesktopBridgeStore({
      userDataDir,
      isPidAlive: (pid) => pid === 999999,
      processId: 88888
    })
    const restartedEngine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      store: restartedStore,
      transport: fake.transport,
      now: () => currentNow,
      pollIntervalMs: 10
    })
    const restartedStatus = await restartedEngine.getStatus()
    expect(restartedStatus.consent.accepted).toBe(true)
    expect(restartedStatus.quota.hourlyUsed).toBe(1)
    expect(restartedStatus.quota.dailyUsed).toBe(1)
    expect(restartedStatus.quota.cooldownRemainingMs).toBe(
      GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS - halfCooldown
    )

    // 4. 跨进程多开锁：另一个存活 PID 持有锁时拒绝并发
    await writeFile(
      join(userDataDir, 'coco-gemini-desktop-bridge.lock'),
      JSON.stringify({ pid: 999999, acquiredAt: currentNow }),
      'utf8'
    )
    currentNow += GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS
    const multiInstanceRes = await restartedEngine.sendMessage({
      sessionId: 'sess-c',
      text: 'blocked by sibling coco',
      gestureToken: issueToken(restartedEngine, 'sess-c', 'blocked by sibling coco'),
      windowVisible: true
    })
    expect(multiInstanceRes.ok).toBe(false)
    if (!multiInstanceRes.ok) {
      expect(multiInstanceRes.code).toBe('single_flight_busy')
    }
    await rm(join(userDataDir, 'coco-gemini-desktop-bridge.lock'), { force: true })

    // 5. 触发熔断后再点「重新检查」：仅解除异常熔断，绝不清零小时/日配额
    await restartedStore.tripCircuit('captcha', '检测到验证码', currentNow)
    const healthReset = await restartedEngine.runHealthCheck({ clearCircuit: true })
    expect(healthReset.allPassed).toBe(true)
    const statusAfterRecheck = await restartedEngine.getStatus()
    expect(statusAfterRecheck.circuit.tripped).toBe(false)
    expect(statusAfterRecheck.quota.hourlyUsed).toBe(1)
    expect(statusAfterRecheck.quota.dailyUsed).toBe(1)

    // 5.5 滑动 5 分钟 6 次后台低频护栏验证（即使已过 2s 防连点，重启后仍保留，越过窗口后放行）
    const stateFile = join(userDataDir, 'coco-gemini-desktop-bridge.json')
    const rawDisk: { sendTimestamps: number[] } = JSON.parse(await readFile(stateFile, 'utf8'))
    const oldestWindowTs = currentNow - 120_000
    rawDisk.sendTimestamps = Array.from(
      { length: GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT },
      (_, idx) => oldestWindowTs + idx * 10_000
    )
    await writeFile(stateFile, JSON.stringify(rawDisk), 'utf8')

    const windowEngine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow,
      pollIntervalMs: 10
    })
    const windowStatus = await windowEngine.getStatus()
    expect(windowStatus.quota.windowUsed).toBe(GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT)
    expect(windowStatus.quota.windowLimit).toBe(GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT)
    expect(windowStatus.quota.windowCooldownRemainingMs).toBe(
      oldestWindowTs + GEMINI_DESKTOP_BRIDGE_WINDOW_MS - currentNow
    )
    const windowBlocked = await windowEngine.sendMessage({
      sessionId: 'sess-w',
      text: 'over 5 min low frequency guard',
      gestureToken: issueToken(windowEngine, 'sess-w', 'over 5 min low frequency guard'),
      windowVisible: true
    })
    expect(windowBlocked.ok).toBe(false)
    if (!windowBlocked.ok) {
      expect(windowBlocked.code).toBe('cooldown_active')
      expect(windowBlocked.message).toContain('5 分钟')
    }
    const windowRestarted = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow,
      pollIntervalMs: 10
    })
    const windowRestartedStatus = await windowRestarted.getStatus()
    expect(windowRestartedStatus.quota.windowUsed).toBe(GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT)
    expect(windowRestartedStatus.quota.windowCooldownRemainingMs).toBeGreaterThan(0)

    // 推进时钟越过最早一条的 5 分钟窗口后自动解除
    currentNow = oldestWindowTs + GEMINI_DESKTOP_BRIDGE_WINDOW_MS + 1_000
    const windowClearedStatus = await windowRestarted.getStatus()
    expect(windowClearedStatus.quota.windowUsed).toBe(GEMINI_DESKTOP_BRIDGE_WINDOW_LIMIT - 1)
    expect(windowClearedStatus.quota.windowCooldownRemainingMs).toBe(0)
    expect(windowClearedStatus.quota.cooldownRemainingMs).toBe(0)

    // 6. 滚动每小时 15 次上限与每日 40 次上限验证
    rawDisk.sendTimestamps = Array.from(
      { length: GEMINI_DESKTOP_BRIDGE_HOURLY_LIMIT },
      (_, idx) => currentNow - (idx + 2) * 60_000
    )
    await writeFile(stateFile, JSON.stringify(rawDisk), 'utf8')

    const hourlyEngine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow
    })
    const hourlyBlocked = await hourlyEngine.sendMessage({
      sessionId: 'sess-h',
      text: 'over hourly limit',
      gestureToken: issueToken(hourlyEngine, 'sess-h', 'over hourly limit'),
      windowVisible: true
    })
    expect(hourlyBlocked.ok).toBe(false)
    if (!hourlyBlocked.ok) {
      expect(hourlyBlocked.code).toBe('hourly_quota_exceeded')
    }

    rawDisk.sendTimestamps = Array.from(
      { length: GEMINI_DESKTOP_BRIDGE_DAILY_LIMIT },
      (_, idx) => currentNow - 2 * 60 * 60 * 1000 - idx * 60_000
    )
    await writeFile(stateFile, JSON.stringify(rawDisk), 'utf8')
    const dailyEngine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow
    })
    const dailyBlocked = await dailyEngine.sendMessage({
      sessionId: 'sess-d',
      text: 'over daily limit',
      gestureToken: issueToken(dailyEngine, 'sess-d', 'over daily limit'),
      windowVisible: true
    })
    expect(dailyBlocked.ok).toBe(false)
    if (!dailyBlocked.ok) {
      expect(dailyBlocked.code).toBe('daily_quota_exceeded')
    }
  })

  it('测谎仪组 3：WAL 防重发/崩溃恢复结果未知 + 双锚点防串台冻结 + 删会话止损丢弃迟到回调', async () => {
    const userDataDir = await createUserDataDir()
    let currentNow = 1_700_000_000_000
    let probePayload = makeHealthyProbe()
    let prepareShouldFail = true
    let invokeMode: 'confirmed' | 'unconfirmed' = 'unconfirmed'
    let pollStep = 0

    const fake = createFakeTransport({
      probe: async () => probePayload,
      prepareAndWrite: async ({ text }) => {
        if (prepareShouldFail) {
          return { ok: false, code: 'write_verify_failed', error: 'readback mismatch' }
        }
        return {
          ok: true,
          baseline_fingerprint: probePayload.transcript_fingerprint,
          process_instance_id: probePayload.process_instance_id,
          editor_readback_len: text.trim().length,
          send_button_ready: true,
          foreground_unchanged: true
        }
      },
      invokeSendOnce: async () => {
        if (invokeMode === 'unconfirmed') {
          return {
            ok: false,
            code: 'invoke_unconfirmed',
            invoke_state: 'invoked_unconfirmed',
            error: 'timeout waiting editor clear'
          }
        }
        return {
          ok: true,
          invoke_state: 'confirmed',
          process_instance_id: probePayload.process_instance_id,
          foreground_unchanged: true
        }
      },
      pollReply: async () => {
        pollStep += 1
        return {
          ok: true,
          window_found: true,
          multiple_windows: false,
          minimized: false,
          isolated_other_desktop: true,
          process_instance_id: probePayload.process_instance_id,
          busy: pollStep < 2,
          has_confirm_card: false,
          safety_state: 'ok',
          safety_reason: '',
          transcript_fingerprint: 'fp-turn1-done',
          reply_text: pollStep < 2 ? '增量片段 1' : '增量片段 1 + 完整答案',
          text_length: 200
        }
      }
    })

    const events: GeminiDesktopBridgeEvent[] = []
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow,
      pollIntervalMs: 10,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()

    // 1. 阶段 1 写入前拒绝/回读失败：主进程严禁清空用户既有草稿（P0#1），不扣配额、保留草稿、绝不调用 invokeSendOnce
    const stage1Fail = await engine.sendMessage({
      sessionId: 'sess-wal',
      text: 'stage1 retryable',
      gestureToken: issueToken(engine, 'sess-wal', 'stage1 retryable'),
      windowVisible: true
    })
    expect(stage1Fail.ok).toBe(false)
    if (!stage1Fail.ok) {
      expect(stage1Fail.code).toBe('write_verify_failed')
      expect(stage1Fail.preserveDraft).toBe(true)
      expect(stage1Fail.quota.dailyUsed).toBe(0)
    }
    expect(fake.clearMock).not.toHaveBeenCalled()
    expect(fake.invokeMock).not.toHaveBeenCalled()

    // 2. 阶段 2 单次点击后未确认：严禁重发、照计配额、标为发送结果未知并熔断
    prepareShouldFail = false
    const unknownRes = await engine.sendMessage({
      sessionId: 'sess-wal',
      text: 'single click only',
      gestureToken: issueToken(engine, 'sess-wal', 'single click only'),
      windowVisible: true
    })
    expect(unknownRes.ok).toBe(false)
    if (!unknownRes.ok) {
      expect(unknownRes.code).toBe('unknown_send_result')
      expect(unknownRes.unknownSendResult).toBe(true)
      expect(unknownRes.preserveDraft).toBe(false)
      expect(unknownRes.quota.dailyUsed).toBe(1)
    }
    expect(fake.invokeMock).toHaveBeenCalledTimes(1)

    // 验证落盘 JSON 绝不含用户消息明文
    const persistedRaw = await readFile(
      join(userDataDir, 'coco-gemini-desktop-bridge.json'),
      'utf8'
    )
    expect(persistedRaw).not.toContain('single click only')

    // 解除熔断并推进冷却，模拟一次正常对话
    await engine.runHealthCheck({ clearCircuit: true })
    currentNow += GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS + 1000
    invokeMode = 'confirmed'

    const okRes = await engine.sendMessage({
      sessionId: 'sess-anchor',
      text: 'hello turn 1',
      gestureToken: issueToken(engine, 'sess-anchor', 'hello turn 1'),
      windowVisible: true
    })
    expect(okRes.ok).toBe(true)
    if (okRes.ok) {
      expect(okRes.clearDraft).toBe(true)
    }
    await waitForEvent(events, (ev) => ev.type === 'completed' && ev.sessionId === 'sess-anchor')
    expect(engine.getSessionAnchor('sess-anchor')?.transcriptFingerprint).toBe('fp-turn1-done')

    // 3. 双锚点防串台：桌面端切了别的聊天导致指纹变化 → 冻结旧会话为只读，零写入零点击
    currentNow += GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS + 1000
    probePayload = makeHealthyProbe({ transcript_fingerprint: 'fp-switched-to-other-chat' })
    const prepareCallsBefore = fake.prepareMock.mock.calls.length
    const invokeCallsBefore = fake.invokeMock.mock.calls.length
    const frozenRes = await engine.sendMessage({
      sessionId: 'sess-anchor',
      text: 'turn 2 after switch',
      gestureToken: issueToken(engine, 'sess-anchor', 'turn 2 after switch'),
      windowVisible: true
    })
    expect(frozenRes.ok).toBe(false)
    if (!frozenRes.ok) {
      expect(frozenRes.code).toBe('session_anchor_mismatch')
      expect(frozenRes.sessionFrozen).toBe(true)
    }
    expect(fake.prepareMock.mock.calls.length).toBe(prepareCallsBefore)
    expect(fake.invokeMock.mock.calls.length).toBe(invokeCallsBefore)

    // 4. 删除会话止损：中止本地轮询并丢弃迟到回调
    currentNow += GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS + 1000
    probePayload = makeHealthyProbe({ transcript_fingerprint: 'fp-new-session' })
    pollStep = 0
    const deleteSessionEvents: GeminiDesktopBridgeEvent[] = []
    engine.subscribe((ev) => {
      if ('sessionId' in ev && ev.sessionId === 'sess-delete') {
        deleteSessionEvents.push(ev)
      }
    })
    const delSend = await engine.sendMessage({
      sessionId: 'sess-delete',
      text: 'will be deleted mid-flight',
      gestureToken: issueToken(engine, 'sess-delete', 'will be deleted mid-flight'),
      windowVisible: true
    })
    expect(delSend.ok).toBe(true)
    const cancelRes = engine.cancelSessionWait('sess-delete')
    expect(cancelRes.cancelledActiveRun).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(deleteSessionEvents).toHaveLength(0)

    // 4b. 手动停止生成：stopGeneration 立即中止轮询并发出 stopped 终态，前端不会永久卡在流式态
    currentNow += GEMINI_DESKTOP_BRIDGE_COOLDOWN_MS + 1000
    probePayload = makeHealthyProbe({ transcript_fingerprint: 'fp-stop-session' })
    pollStep = 0
    const stopSend = await engine.sendMessage({
      sessionId: 'sess-stop',
      text: 'will be stopped manually',
      gestureToken: issueToken(engine, 'sess-stop', 'will be stopped manually'),
      windowVisible: true
    })
    expect(stopSend.ok).toBe(true)
    const stopRes = await engine.stopGeneration('sess-stop')
    expect(stopRes).toEqual({ ok: true, stopped: true })
    const stoppedEv = await waitForEvent(
      events,
      (ev) => ev.type === 'stopped' && ev.sessionId === 'sess-stop'
    )
    expect(stoppedEv.type).toBe('stopped')

    // 5. 崩溃重启恢复：磁盘遗留 activeWal.status = 'invoking' 时自动标为发送结果未知并熔断
    const crashDir = await createUserDataDir()
    await writeFile(
      join(crashDir, 'coco-gemini-desktop-bridge.json'),
      JSON.stringify({
        schemaVersion: 1,
        consent: { accepted: true, version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION },
        sendTimestamps: [currentNow - 1000],
        circuit: { tripped: false },
        activeWal: {
          requestId: 'req-crashed',
          sessionId: 'sess-crashed',
          textDigest: 'b'.repeat(64),
          processInstanceId: '4242:133000000000000000',
          baselineFingerprint: 'fp-0',
          startedAt: currentNow - 1000,
          status: 'invoking'
        },
        unknownSendSessionIds: []
      }),
      'utf8'
    )
    const crashRecovered = new GeminiDesktopBridgeEngine({
      userDataDir: crashDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => currentNow
    })
    const crashStatus = await crashRecovered.getStatus()
    expect(crashStatus.circuit.tripped).toBe(true)
    expect(crashStatus.circuit.reasonCode).toBe('unknown_send_result')
    expect(crashStatus.unknownSendSessionIds).toContain('sess-crashed')
  })

  it('passes through normalized detected_model to health.detectedModel without affecting 7-item checks', async () => {
    const userDataDir = await createUserDataDir()
    let probePayload: BridgeProbePayload = makeHealthyProbe({ detected_model: '  Neon  ' })
    const fake = createFakeTransport({
      probe: async () => probePayload
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      now: () => 1_760_000_000_000
    })

    const neonReport = await engine.runHealthCheck()
    expect(neonReport.allPassed).toBe(true)
    expect(neonReport.items).toHaveLength(7)
    expect(neonReport.detectedModel).toBe('Neon')

    const longName = `Gemini-${'X'.repeat(80)}`
    probePayload = makeHealthyProbe({ detected_model: longName })
    const cappedReport = await engine.runHealthCheck()
    expect(cappedReport.allPassed).toBe(true)
    expect(cappedReport.detectedModel).toBe(longName.slice(0, 64))

    for (const emptyCandidate of [undefined, '', '   \t\n  ']) {
      const nextProbe = makeHealthyProbe()
      if (emptyCandidate === undefined) {
        delete nextProbe.detected_model
      } else {
        nextProbe.detected_model = emptyCandidate
      }
      probePayload = nextProbe
      const report = await engine.runHealthCheck()
      expect(report.allPassed).toBe(true)
      expect(report.items).toHaveLength(7)
      expect(report.detectedModel).toBeUndefined()
      expect('detectedModel' in report).toBe(false)
    }
  })
})
