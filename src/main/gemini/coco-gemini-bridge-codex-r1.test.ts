import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GeminiDesktopBridgeEvent } from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import {
  GeminiDesktopBridgeEngine,
  computeGeminiBridgeTextDigest
} from './coco-gemini-bridge-engine'
import * as stateIo from './coco-gemini-bridge-state-io'
import { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgePollReplyResult,
  BridgeProbePayload,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-r1-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  vi.restoreAllMocks()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
})

function makeProbe(overrides?: Partial<BridgeProbePayload>): BridgeProbePayload {
  return {
    ok: true,
    window_found: true,
    multiple_windows: false,
    pid: 4321,
    process_instance_id: '2026:4321',
    executable_path: 'C:\\Program Files\\Google\\Gemini\\Gemini.exe',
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
    is_task_mode: false,
    busy: false,
    send_button_ready: false,
    has_confirm_card: false,
    safety_state: 'ok',
    safety_reason: '',
    transcript_fingerprint: 'fp-base',
    page_view: 'chat',
    ui_mode: 'chat',
    gemini_memory_mb: 256,
    process_count: 1,
    ...overrides
  }
}

function makeBaseTransport(
  overrides?: Partial<GeminiDesktopBridgeTransport>
): GeminiDesktopBridgeTransport {
  return {
    verifyBinary: vi.fn(async () => ({
      ok: true as const,
      status: 'ready' as const,
      binDir: 'C:\\coco',
      binaryPath: 'C:\\coco\\coco-gemini-bridge.exe',
      manifestPath: 'C:\\coco\\manifest.sha256.json',
      dotnetRuntimePath: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319',
      verifiedFiles: { 'coco-gemini-bridge.exe': 'abc' }
    })),
    probe: vi.fn(async () => makeProbe()),
    prepareAndWrite: vi.fn(async () => ({
      ok: true as const,
      baseline_fingerprint: 'fp-base',
      baseline_tail: '',
      process_instance_id: '2026:4321',
      editor_readback_len: 5,
      send_button_ready: true,
      foreground_unchanged: true
    })),
    invokeSendOnce: vi.fn(async () => ({
      ok: true as const,
      invoke_state: 'confirmed' as const,
      process_instance_id: '2026:4321',
      foreground_unchanged: true
    })),
    clearEditor: vi.fn(async () => ({ ok: true })),
    pollReply: vi.fn(async () => ({
      ok: true,
      process_instance_id: '2026:4321',
      busy: false,
      has_confirm_card: false,
      safety_state: 'ok' as const,
      transcript_fingerprint: 'fp-done',
      reply_text: '完成回复',
      prompt_observed: true,
      session_switched: false
    })),
    stopGeneration: vi.fn(async () => ({ ok: true, stopped: true })),
    dispose: vi.fn(),
    ...overrides
  }
}

function issueToken(engine: GeminiDesktopBridgeEngine, sessionId: string, text: string): string {
  const res = engine.issueHumanGestureToken({
    sessionId,
    textDigest: computeGeminiBridgeTextDigest(text),
    windowVisible: true
  })
  if (!res.ok) {
    throw new Error(res.message)
  }
  return res.token
}

describe('Codex R1 Batch A regressions (#1, #4, #6)', () => {
  it('#1 (P0): expectedUiMode 不一致时在体检、写入前与点击发送前均立即中止，禁自动切换与重发', async () => {
    // 1. 体检阶段即发现桌面端已切到 task 模式，但用户预期 chat 模式 -> 立即中止，绝不调用 prepareAndWrite / invokeSendOnce
    const dir1 = await createTempDir()
    const t1 = makeBaseTransport({
      probe: vi.fn(async () =>
        makeProbe({
          in_chat_mode: false,
          is_task_mode: true,
          chat_button_state: 'off',
          task_button_state: 'on',
          page_view: 'task',
          ui_mode: 'task'
        })
      )
    })
    const engine1 = new GeminiDesktopBridgeEngine({
      userDataDir: dir1,
      platform: 'win32',
      transport: t1
    })
    await engine1.acceptConsent()
    const r1 = await engine1.sendMessage({
      sessionId: 's-mode-1',
      text: '普通聊天内容',
      gestureToken: issueToken(engine1, 's-mode-1', '普通聊天内容'),
      windowVisible: true,
      expectedUiMode: 'chat'
    })
    expect(r1.ok).toBe(false)
    if (!r1.ok) {
      expect(r1.code).toBe('ui_mode_mismatch')
      expect(r1.preserveDraft).toBe(true)
    }
    expect(t1.prepareAndWrite).not.toHaveBeenCalled()
    expect(t1.invokeSendOnce).not.toHaveBeenCalled()

    // 2. 点击发送前 TOCTOU 切换模式 -> 透传 expectedUiMode，返回 ui_mode_mismatch + not_invoked 时回滚输入框并保留草稿
    const dir2 = await createTempDir()
    const t2 = makeBaseTransport({
      invokeSendOnce: vi.fn(async () => ({
        ok: false as const,
        code: 'ui_mode_mismatch',
        invoke_state: 'not_invoked' as const,
        error: 'Gemini desktop UI mode changed immediately before click.'
      }))
    })
    const engine2 = new GeminiDesktopBridgeEngine({
      userDataDir: dir2,
      platform: 'win32',
      transport: t2
    })
    await engine2.acceptConsent()
    const r2 = await engine2.sendMessage({
      sessionId: 's-mode-2',
      text: '普通聊天内容2',
      gestureToken: issueToken(engine2, 's-mode-2', '普通聊天内容2'),
      windowVisible: true,
      expectedUiMode: 'chat'
    })
    expect(r2.ok).toBe(false)
    if (!r2.ok) {
      expect(r2.code).toBe('ui_mode_mismatch')
      expect(r2.preserveDraft).toBe(true)
    }
    expect(t2.prepareAndWrite).toHaveBeenCalledWith(
      expect.objectContaining({ expectedUiMode: 'chat' })
    )
    expect(t2.invokeSendOnce).toHaveBeenCalledWith(
      expect.objectContaining({ expectedUiMode: 'chat' })
    )
    expect(t2.clearEditor).toHaveBeenCalledTimes(1)
  })

  it('#4 (P1): 工作模式等待授权卡保留单飞锁与归属并推送镜面卡，人工确认后继续回读直到完成；阶段停顿不提前完结', async () => {
    const dir = await createTempDir()
    const events: GeminiDesktopBridgeEvent[] = []
    const pollSeq: BridgePollReplyResult[] = [
      // 1) 阶段性停顿但 task_status=running -> 绝不当作完成
      {
        ok: true,
        process_instance_id: '2026:4321',
        busy: false,
        has_confirm_card: false,
        safety_state: 'ok',
        transcript_fingerprint: 'fp-step-1',
        reply_text: '正在准备步骤 1',
        prompt_observed: true,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'running',
        task_progress: 'Running task: step 1'
      },
      // 2) 弹出可验证的人工授权确认卡（safety_state=confirm_card + has_confirm_card=true）-> 必须推送交互卡、不熔断、不释放单飞锁
      {
        ok: true,
        process_instance_id: '2026:4321',
        busy: false,
        has_confirm_card: true,
        safety_state: 'confirm_card',
        safety_reason: 'Permission confirmation dialog detected',
        transcript_fingerprint: 'fp-step-1',
        reply_text: '正在准备步骤 1',
        prompt_observed: true,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'awaiting_approval',
        task_progress: 'Waiting for user approval',
        interactive_cards: [
          {
            fingerprint: 'card-approve-1',
            kind: 'sensitive_confirm',
            title: '允许执行命令？',
            body: '需要你的批准才能继续',
            high_risk: true,
            actions: [
              { name: 'Allow once', label: '允许一次', kind: 'primary' },
              { name: 'Deny', label: '拒绝', kind: 'secondary' }
            ]
          }
        ]
      },
      // 3) 人工点击允许后继续执行并完成
      {
        ok: true,
        process_instance_id: '2026:4321',
        busy: false,
        has_confirm_card: false,
        safety_state: 'ok',
        transcript_fingerprint: 'fp-done',
        reply_text: '工作任务已完成并输出结果',
        prompt_observed: true,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'completed',
        task_progress: 'Task completed'
      },
      {
        ok: true,
        process_instance_id: '2026:4321',
        busy: false,
        has_confirm_card: false,
        safety_state: 'ok',
        transcript_fingerprint: 'fp-done',
        reply_text: '工作任务已完成并输出结果',
        prompt_observed: true,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'completed',
        task_progress: 'Task completed'
      }
    ]
    let pollIdx = 0
    let inFlightDuringApproval = false
    const transport = makeBaseTransport({
      probe: vi.fn(async () =>
        makeProbe({
          in_chat_mode: false,
          is_task_mode: true,
          chat_button_state: 'off',
          task_button_state: 'on',
          page_view: 'task',
          ui_mode: 'task'
        })
      ),
      pollReply: vi.fn(async () => {
        const current = pollSeq[Math.min(pollIdx, pollSeq.length - 1)]
        pollIdx += 1
        return current
      })
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir: dir,
      platform: 'win32',
      transport,
      pollIntervalMs: 5,
      onEvent: (evt) => {
        events.push(evt)
        if (evt.type === 'reply_chunk' && evt.taskStatus === 'awaiting_approval') {
          void engine.getStatus().then((s) => {
            inFlightDuringApproval = s.quota.inFlight
          })
        }
      }
    })
    await engine.acceptConsent()
    const sendRes = await engine.sendMessage({
      sessionId: 's-task-approve',
      text: '帮我整理报告',
      gestureToken: issueToken(engine, 's-task-approve', '帮我整理报告'),
      windowVisible: true,
      expectedUiMode: 'task'
    })
    expect(sendRes.ok).toBe(true)

    await vi.waitFor(
      () => {
        expect(events.some((e) => e.type === 'completed')).toBe(true)
      },
      { timeout: 3000 }
    )

    expect(events.some((e) => e.type === 'interactive_cards' && e.cards.length === 1)).toBe(true)
    expect(
      events.some((e) => e.type === 'reply_chunk' && e.taskStatus === 'awaiting_approval')
    ).toBe(true)
    expect(events.some((e) => e.type === 'error' && e.code === 'confirm_card')).toBe(false)
    expect(inFlightDuringApproval).toBe(true)
    const completed = events.find((e) => e.type === 'completed')
    expect(completed?.type === 'completed' ? completed.replyText : '').toBe(
      '工作任务已完成并输出结果'
    )
    const finalStatus = await engine.getStatus()
    expect(finalStatus.circuit.tripped).toBe(false)
  })

  it('#4 (P1): 工作任务明确返回 failed 或 cancelled 时正确收口且不误报 completed', async () => {
    const dir = await createTempDir()
    const events: GeminiDesktopBridgeEvent[] = []
    const transport = makeBaseTransport({
      probe: vi.fn(async () =>
        makeProbe({
          in_chat_mode: false,
          is_task_mode: true,
          chat_button_state: 'off',
          task_button_state: 'on',
          page_view: 'task',
          ui_mode: 'task'
        })
      ),
      pollReply: vi.fn(async () => ({
        ok: true,
        process_instance_id: '2026:4321',
        busy: false,
        has_confirm_card: false,
        safety_state: 'ok' as const,
        transcript_fingerprint: 'fp-failed',
        reply_text: '',
        prompt_observed: true,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'failed' as const,
        task_progress: 'Task failed'
      }))
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir: dir,
      platform: 'win32',
      transport,
      pollIntervalMs: 5,
      onEvent: (evt) => events.push(evt)
    })
    await engine.acceptConsent()
    const res = await engine.sendMessage({
      sessionId: 's-task-fail',
      text: '执行会失败的任务',
      gestureToken: issueToken(engine, 's-task-fail', '执行会失败的任务'),
      windowVisible: true,
      expectedUiMode: 'task'
    })
    expect(res.ok).toBe(true)
    await vi.waitFor(
      () => {
        expect(events.some((e) => e.type === 'error' && e.code === 'task_failed')).toBe(true)
      },
      { timeout: 3000 }
    )
    expect(events.some((e) => e.type === 'completed')).toBe(false)
  })

  it('#4 R2 (P1): 同进程 busy=true 且 prompt_observed=false 带授权卡时不推送新卡并熔断 confirm_card，且会清理此前已推旧卡', async () => {
    // 1. 首轮即出现 busy=true + prompt_observed=false + confirm_card -> 绝不 emit 非空 interactive_cards，直接熔断 confirm_card
    const dir1 = await createTempDir()
    const events1: GeminiDesktopBridgeEvent[] = []
    const t1 = makeBaseTransport({
      probe: vi.fn(async () =>
        makeProbe({
          in_chat_mode: false,
          is_task_mode: true,
          chat_button_state: 'off',
          task_button_state: 'on',
          page_view: 'task',
          ui_mode: 'task'
        })
      ),
      pollReply: vi.fn(async () => ({
        ok: true,
        process_instance_id: '2026:4321',
        busy: true,
        has_confirm_card: true,
        safety_state: 'confirm_card' as const,
        safety_reason: 'Unverified foreign confirmation card',
        transcript_fingerprint: 'fp-other-chat',
        reply_text: '他会话输出',
        prompt_observed: false,
        session_switched: false,
        page_view: 'task' as const,
        ui_mode: 'task' as const,
        task_status: 'awaiting_approval' as const,
        interactive_cards: [
          {
            fingerprint: 'card-foreign-1',
            kind: 'sensitive_confirm' as const,
            title: '允许删除文件？',
            body: '来自未归属会话的权限卡',
            high_risk: true,
            actions: [{ name: 'Allow once', label: '允许一次', kind: 'primary' as const }]
          }
        ]
      }))
    })
    const engine1 = new GeminiDesktopBridgeEngine({
      userDataDir: dir1,
      platform: 'win32',
      transport: t1,
      pollIntervalMs: 5,
      onEvent: (evt) => events1.push(evt)
    })
    await engine1.acceptConsent()
    const send1 = await engine1.sendMessage({
      sessionId: 's-unowned-confirm',
      text: '执行任务',
      gestureToken: issueToken(engine1, 's-unowned-confirm', '执行任务'),
      windowVisible: true,
      expectedUiMode: 'task'
    })
    expect(send1.ok).toBe(true)
    await vi.waitFor(
      () => {
        expect(events1.some((e) => e.type === 'error' && e.code === 'confirm_card')).toBe(true)
      },
      { timeout: 3000 }
    )
    expect(events1.some((e) => e.type === 'interactive_cards' && e.cards.length > 0)).toBe(false)

    // 2. 先正常推出卡片，随后切到 prompt_observed=false + confirm_card -> 立刻清空旧卡并熔断，绝不推送新卡
    const dir2 = await createTempDir()
    const events2: GeminiDesktopBridgeEvent[] = []
    let idx = 0
    const seq: BridgePollReplyResult[] = [
      {
        ok: true,
        process_instance_id: '2026:4321',
        busy: true,
        has_confirm_card: false,
        safety_state: 'ok',
        transcript_fingerprint: 'fp-owned',
        reply_text: '正在准备',
        prompt_observed: true,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'running',
        interactive_cards: [
          {
            fingerprint: 'card-owned-1',
            kind: 'research_plan',
            title: '研究计划',
            body: '',
            actions: [{ name: 'Start research', label: '开始', kind: 'primary' }]
          }
        ]
      },
      {
        ok: true,
        process_instance_id: '2026:4321',
        busy: true,
        has_confirm_card: true,
        safety_state: 'confirm_card',
        safety_reason: 'Ownership lost on confirm card',
        transcript_fingerprint: 'fp-foreign',
        reply_text: '',
        prompt_observed: false,
        session_switched: false,
        page_view: 'task',
        ui_mode: 'task',
        task_status: 'awaiting_approval',
        interactive_cards: [
          {
            fingerprint: 'card-foreign-2',
            kind: 'sensitive_confirm',
            title: '他人确认卡',
            body: '',
            actions: [{ name: 'Allow once', label: '允许', kind: 'primary' }]
          }
        ]
      }
    ]
    const t2 = makeBaseTransport({
      probe: vi.fn(async () =>
        makeProbe({
          in_chat_mode: false,
          is_task_mode: true,
          chat_button_state: 'off',
          task_button_state: 'on',
          page_view: 'task',
          ui_mode: 'task'
        })
      ),
      pollReply: vi.fn(async () => seq[Math.min(idx++, seq.length - 1)])
    })
    const engine2 = new GeminiDesktopBridgeEngine({
      userDataDir: dir2,
      platform: 'win32',
      transport: t2,
      pollIntervalMs: 5,
      onEvent: (evt) => events2.push(evt)
    })
    await engine2.acceptConsent()
    const send2 = await engine2.sendMessage({
      sessionId: 's-stale-clear',
      text: '执行任务 2',
      gestureToken: issueToken(engine2, 's-stale-clear', '执行任务 2'),
      windowVisible: true,
      expectedUiMode: 'task'
    })
    expect(send2.ok).toBe(true)
    await vi.waitFor(
      () => {
        expect(events2.some((e) => e.type === 'error' && e.code === 'confirm_card')).toBe(true)
      },
      { timeout: 3000 }
    )
    const cardEvents = events2.filter((e) => e.type === 'interactive_cards')
    expect(cardEvents).toHaveLength(2)
    expect(
      cardEvents[0]?.type === 'interactive_cards' ? cardEvents[0].cards[0]?.fingerprint : ''
    ).toBe('card-owned-1')
    expect(cardEvents[1]?.type === 'interactive_cards' ? cardEvents[1].cards : null).toEqual([])
  })

  it('#6 (P1): acceptConsent 与 revokeConsent 落盘失败时绝不污染内存缓存，后续普通读取仍以磁盘为准', async () => {
    const dir = await createTempDir()
    const store = new GeminiDesktopBridgeStore({ userDataDir: dir })

    // 1. 首次授权落盘失败：抛出错误，后续普通 load() 仍为未授权且磁盘无文件
    const failOnce = vi
      .spyOn(stateIo, 'writeBridgeStateFileAtomic')
      .mockRejectedValueOnce(new Error('ENOSPC: disk full'))
    await expect(store.acceptConsent(1_000)).rejects.toThrow('ENOSPC')
    const afterFailedAccept = await store.load(1_001)
    expect(afterFailedAccept.consent.accepted).toBe(false)
    await expect(stat(join(dir, 'coco-gemini-desktop-bridge.json'))).rejects.toThrow()
    failOnce.mockRestore()

    // 2. 正常授权落盘成功
    await store.acceptConsent(2_000)
    expect((await store.load(2_001)).consent.accepted).toBe(true)

    // 3. 撤销授权落盘失败：保持已落盘状态，绝不返回内存假撤销
    vi.spyOn(stateIo, 'writeBridgeStateFileAtomic').mockRejectedValueOnce(
      new Error('EBUSY: file locked')
    )
    await expect(store.revokeConsent(3_000)).rejects.toThrow('EBUSY')
    const afterFailedRevoke = await store.load(3_001)
    expect(afterFailedRevoke.consent.accepted).toBe(true)
  })
})
