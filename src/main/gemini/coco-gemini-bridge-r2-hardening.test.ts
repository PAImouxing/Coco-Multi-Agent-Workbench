import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GeminiDesktopBridgeEvent } from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  computeGeminiBridgeTextDigest,
  GeminiDesktopBridgeEngine
} from './coco-gemini-bridge-engine'
import { acquireBridgeLockFile } from './coco-gemini-bridge-state-schema'
import { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgePollReplyResult,
  BridgePrepareWriteResult,
  BridgeProbePayload,
  BridgeStopResult,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

const tempDirs: string[] = []

async function createUserDataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-bridge-r2-'))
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

function makeProbe(): BridgeProbePayload {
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
    process_count: 4
  }
}

function makeTransport(overrides?: {
  prepareAndWrite?: (params: { text: string }) => Promise<BridgePrepareWriteResult>
  pollReply?: () => Promise<BridgePollReplyResult>
  stopGeneration?: () => Promise<BridgeStopResult>
}) {
  const prepareMock = vi.fn(
    overrides?.prepareAndWrite ??
      (async ({ text }) => ({
        ok: true as const,
        baseline_fingerprint: 'fp-base-001',
        baseline_tail: '',
        process_instance_id: '5150:133000000000000001',
        editor_readback_len: text.trim().length,
        send_button_ready: true,
        foreground_unchanged: true
      }))
  )
  const invokeMock = vi.fn(async () => ({
    ok: true as const,
    invoke_state: 'confirmed' as const,
    process_instance_id: '5150:133000000000000001',
    foreground_unchanged: true
  }))
  const clearMock = vi.fn(async () => ({ ok: true }))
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
        process_instance_id: '5150:133000000000000001'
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
    probe: vi.fn(async () => makeProbe()),
    prepareAndWrite: prepareMock,
    invokeSendOnce: invokeMock,
    clearEditor: clearMock,
    pollReply: pollMock,
    stopGeneration: stopMock
  }
  return { transport, prepareMock, invokeMock, clearMock, pollMock, stopMock }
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

describe('Wave 2B R2 残余竞态与边界缺陷反例回归测试', () => {
  it('R2-P0#3: 拿锁期间或异步重载授权期间到达 cancelSessionWait 均零点击并拦截', async () => {
    // Case A: cancelSessionWait arrives while awaiting cross-process lock acquisition.
    const dirA = await createUserDataDir()
    const storeA = new GeminiDesktopBridgeStore({ userDataDir: dirA })
    let lockEntered!: () => void
    const lockEnteredPromise = new Promise<void>((r) => {
      lockEntered = r
    })
    let releaseLock!: () => void
    const lockGate = new Promise<void>((r) => {
      releaseLock = r
    })
    const origAcquire = storeA.acquireCrossProcessLock.bind(storeA)
    vi.spyOn(storeA, 'acquireCrossProcessLock').mockImplementationOnce(async (now) => {
      lockEntered()
      await lockGate
      return await origAcquire(now)
    })
    const fakeA = makeTransport()
    const engineA = new GeminiDesktopBridgeEngine({
      userDataDir: dirA,
      store: storeA,
      platform: 'win32',
      transport: fakeA.transport
    })
    await engineA.acceptConsent()
    const sendA = engineA.sendMessage({
      sessionId: 's-r2-cancel-lock',
      text: 'cancel during lock',
      gestureToken: issueToken(engineA, 's-r2-cancel-lock', 'cancel during lock'),
      windowVisible: true
    })
    await lockEnteredPromise
    engineA.cancelSessionWait('s-r2-cancel-lock')
    releaseLock()
    const resA = await sendA
    expect(resA.ok).toBe(false)
    if (!resA.ok) {
      expect(resA.code).toBe('session_discarded')
    }
    expect(fakeA.prepareMock).not.toHaveBeenCalled()
    expect(fakeA.invokeMock).not.toHaveBeenCalled()

    // Case B: cancelSessionWait arrives after prepareAndWrite while isConsentActive reloads disk state.
    const dirB = await createUserDataDir()
    const storeB = new GeminiDesktopBridgeStore({ userDataDir: dirB })
    let prepareDone = false
    let reloadEntered!: () => void
    const reloadEnteredPromise = new Promise<void>((r) => {
      reloadEntered = r
    })
    let releaseReload!: () => void
    const reloadGate = new Promise<void>((r) => {
      releaseReload = r
    })
    const origLoad = storeB.load.bind(storeB)
    let interceptedReload = false
    vi.spyOn(storeB, 'load').mockImplementation(async (now, opts) => {
      if (prepareDone && !interceptedReload && opts?.forceReload) {
        interceptedReload = true
        reloadEntered()
        await reloadGate
      }
      return await origLoad(now, opts)
    })
    const fakeB = makeTransport({
      prepareAndWrite: async ({ text }) => {
        prepareDone = true
        return {
          ok: true,
          baseline_fingerprint: 'fp-base-001',
          baseline_tail: '',
          process_instance_id: '5150:133000000000000001',
          editor_readback_len: text.length,
          send_button_ready: true,
          foreground_unchanged: true
        }
      }
    })
    const engineB = new GeminiDesktopBridgeEngine({
      userDataDir: dirB,
      store: storeB,
      platform: 'win32',
      transport: fakeB.transport
    })
    await engineB.acceptConsent()
    // Pre-existing stale discard flag before sendMessage must be cleared synchronously.
    engineB.cancelSessionWait('s-r2-cancel-reload')
    const sendB = engineB.sendMessage({
      sessionId: 's-r2-cancel-reload',
      text: 'cancel during consent reload',
      gestureToken: issueToken(engineB, 's-r2-cancel-reload', 'cancel during consent reload'),
      windowVisible: true
    })
    await reloadEnteredPromise
    engineB.cancelSessionWait('s-r2-cancel-reload')
    releaseReload()
    const resB = await sendB
    expect(resB.ok).toBe(false)
    if (!resB.ok) {
      expect(resB.code).toBe('session_discarded')
    }
    expect(fakeB.invokeMock).not.toHaveBeenCalled()
    expect(fakeB.clearMock).toHaveBeenCalledTimes(1)
  })

  it('R2-P1#5: 多进程并发回收过期锁受 .reclaim 互斥保护，仅一胜者且新锁不被误删', async () => {
    const userDataDir = await createUserDataDir()
    const lockPath = join(userDataDir, 'coco-gemini-desktop-bridge.lock')
    const now = 1_750_000_500_000
    await writeFile(lockPath, JSON.stringify({ pid: 99999, acquiredAt: now - 600_000 }), 'utf8')

    const contenderPids = [4101, 4102, 4103, 4104, 4105, 4106]
    const results = await Promise.all(
      contenderPids.map(async (pid) => ({
        pid,
        acquired: await acquireBridgeLockFile({
          lockPath,
          processId: pid,
          now,
          isPidAlive: (candidate) => candidate >= 4000 && candidate < 5000
        })
      }))
    )

    const winners = results.filter((item) => item.acquired)
    expect(winners).toHaveLength(1)
    const persistedLock: unknown = JSON.parse(await readFile(lockPath, 'utf8'))
    expect(persistedLock).toMatchObject({ pid: winners[0].pid })
    await expect(readFile(`${lockPath}.reclaim`, 'utf8')).rejects.toThrow()
  })

  it('R2-P1#6: 切会话冻结遇盘满异常仍发 session_frozen、保未知状态、启应急锁且不清 WAL', async () => {
    const userDataDir = await createUserDataDir()
    const store = new GeminiDesktopBridgeStore({ userDataDir })
    const clearWalSpy = vi.spyOn(store, 'clearActiveWal')
    vi.spyOn(store, 'freezeSession').mockRejectedValueOnce(new Error('ENOSPC: disk full'))
    vi.spyOn(store, 'markUnknownSendResult').mockRejectedValueOnce(new Error('ENOSPC: disk full'))

    const events: GeminiDesktopBridgeEvent[] = []
    const fake = makeTransport({
      pollReply: async () => ({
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
        transcript_fingerprint: 'fp-switched-other-chat',
        prompt_observed: false,
        session_switched: true,
        reply_text: '另一个对话的内容',
        text_length: 90
      })
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      store,
      platform: 'win32',
      transport: fake.transport,
      pollIntervalMs: 10,
      onEvent: (ev) => events.push(ev)
    })
    await engine.acceptConsent()
    const sent = await engine.sendMessage({
      sessionId: 's-r2-freeze-enospc',
      text: 'freeze disk full',
      gestureToken: issueToken(engine, 's-r2-freeze-enospc', 'freeze disk full'),
      windowVisible: true
    })
    expect(sent.ok).toBe(true)

    const frozenEv = await waitFor(() => events.find((e) => e.type === 'session_frozen'))
    expect(frozenEv.type).toBe('session_frozen')
    expect(clearWalSpy).not.toHaveBeenCalled()

    const status = await engine.getStatus()
    expect(status.quota.inFlight).toBe(false)
    expect(status.circuit.tripped).toBe(true)
    expect(status.circuit.reasonCode).toBe('unknown_send_result')
    expect(status.unknownSendSessionIds).toContain('s-r2-freeze-enospc')
  })

  it('R2-P1#7: 原生 stopGeneration 返回 stopped=false 不中止轮询不发 stopped 并继续完成 completed', async () => {
    const userDataDir = await createUserDataDir()
    let allowFinish = false
    const events: GeminiDesktopBridgeEvent[] = []
    const fake = makeTransport({
      pollReply: async () => ({
        ok: true,
        window_found: true,
        multiple_windows: false,
        minimized: false,
        isolated_other_desktop: true,
        process_instance_id: '5150:133000000000000001',
        busy: !allowFinish,
        has_confirm_card: false,
        safety_state: 'ok',
        safety_reason: '',
        transcript_fingerprint: allowFinish ? 'fp-r2-completed-final' : 'fp-r2-streaming-mid',
        prompt_observed: true,
        session_switched: false,
        reply_text: allowFinish ? '完整收官回复' : '生成进行中...',
        text_length: allowFinish ? 180 : 60
      }),
      stopGeneration: async () => ({
        ok: true,
        stopped: false,
        process_instance_id: '5150:133000000000000001'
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
      sessionId: 's-r2-stop-false',
      text: 'stop failed continues',
      gestureToken: issueToken(engine, 's-r2-stop-false', 'stop failed continues'),
      windowVisible: true
    })
    expect(sent.ok).toBe(true)
    await waitFor(() => events.find((e) => e.type === 'reply_chunk'))

    await expect(engine.stopGeneration('s-r2-stop-false')).resolves.toEqual({
      ok: true,
      stopped: false
    })
    expect(events.some((e) => e.type === 'stopped')).toBe(false)

    allowFinish = true
    const completedEv = await waitFor(() => events.find((e) => e.type === 'completed'))
    expect(completedEv.type === 'completed' && completedEv.replyText).toBe('完整收官回复')
    expect(events.filter((e) => e.type === 'stopped')).toHaveLength(0)
    expect(events.filter((e) => e.type === 'completed')).toHaveLength(1)
    expect(engine.getSessionAnchor('s-r2-stop-false')?.transcriptFingerprint).toBe(
      'fp-r2-completed-final'
    )
  })

  it('R2-P0#1: preparing 阶段尚未绑定完整归属凭据时调用 stopGeneration 仅取消本地等待，严禁点击原生停止', async () => {
    const userDataDir = await createUserDataDir()
    let prepareEntered!: () => void
    const prepareEnteredPromise = new Promise<void>((r) => {
      prepareEntered = r
    })
    let releasePrepare!: () => void
    const prepareGate = new Promise<void>((r) => {
      releasePrepare = r
    })
    const fake = makeTransport({
      prepareAndWrite: async ({ text }) => {
        prepareEntered()
        await prepareGate
        return {
          ok: true,
          baseline_fingerprint: 'fp-base-001',
          baseline_tail: '',
          process_instance_id: '5150:133000000000000001',
          editor_readback_len: text.trim().length,
          send_button_ready: true,
          foreground_unchanged: true
        }
      }
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      transport: fake.transport,
      pollIntervalMs: 10
    })
    await engine.acceptConsent()

    const sendPromise = engine.sendMessage({
      sessionId: 's-r2-prep-stop',
      text: 'prepare phase stop test',
      gestureToken: issueToken(engine, 's-r2-prep-stop', 'prepare phase stop test'),
      windowVisible: true
    })
    await prepareEnteredPromise

    await expect(engine.stopGeneration('s-r2-prep-stop')).resolves.toEqual({
      ok: true,
      stopped: true
    })
    expect(fake.stopMock).not.toHaveBeenCalled()

    releasePrepare()
    const sendRes = await sendPromise
    expect(sendRes.ok).toBe(false)
    if (!sendRes.ok) {
      expect(sendRes.code).toBe('session_discarded')
    }
    expect(fake.stopMock).not.toHaveBeenCalled()
    expect(fake.invokeMock).not.toHaveBeenCalled()
    expect(fake.clearMock).toHaveBeenCalledTimes(1)
    const status = await engine.getStatus()
    expect(status.quota.inFlight).toBe(false)
    expect(status.quota.dailyUsed).toBe(0)
  })
})
