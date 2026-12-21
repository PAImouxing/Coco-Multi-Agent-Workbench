import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isForbiddenGeminiCardActionName } from '../../shared/agent-accounts/gemini-desktop-bridge-types'
import { GeminiDesktopBridgeEngine } from './coco-gemini-bridge-engine'
import { evaluateProbeHealthReport } from './coco-gemini-bridge-health'
import { GeminiDesktopBridgeStore } from './coco-gemini-bridge-store'
import type {
  BridgeControlsPayload,
  BridgeProbePayload,
  GeminiDesktopBridgeTransport
} from './coco-gemini-bridge-transport-types'
import { normalizeWireInteractiveCards } from './coco-gemini-bridge-wire-normalize'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coco-gemini-controls-'))
  tempDirs.push(dir)
  return dir
}

function makeBaseProbe(overrides: Partial<BridgeProbePayload> = {}): BridgeProbePayload {
  return {
    ok: true,
    window_found: true,
    multiple_windows: false,
    pid: 1234,
    process_instance_id: '1234:999',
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
    editor_placeholder: '问问 Gemini',
    chat_button_state: 'on',
    task_button_state: 'off',
    in_chat_mode: true,
    busy: false,
    send_button_ready: true,
    has_confirm_card: false,
    safety_state: 'ok',
    safety_reason: '',
    transcript_fingerprint: 'fp-1',
    detected_model: 'Everyday help (Helium)',
    page_view: 'chat',
    non_chat_page_name: '',
    deep_research_enabled: false,
    interactive_cards: [],
    gemini_memory_mb: 128,
    process_count: 1,
    ...overrides
  }
}

function makeMockTransport(
  overrides: Partial<GeminiDesktopBridgeTransport> = {}
): GeminiDesktopBridgeTransport {
  return {
    verifyBinary: vi.fn(async () => ({
      ok: true as const,
      status: 'ready' as const,
      binDir: 'C:\\fake',
      binaryPath: 'C:\\fake\\coco-gemini-bridge.exe',
      manifestPath: 'C:\\fake\\coco-gemini-bridge.sha256.json',
      dotnetRuntimePath: 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319',
      verifiedFiles: { 'coco-gemini-bridge.exe': 'a'.repeat(64) }
    })),
    probe: vi.fn(async () => makeBaseProbe()),
    prepareAndWrite: vi.fn(),
    invokeSendOnce: vi.fn(),
    clearEditor: vi.fn(),
    pollReply: vi.fn(),
    stopGeneration: vi.fn(),
    listControls: vi.fn(async () => ({
      ok: true,
      process_instance_id: '1234:999',
      current_model: 'Deeper analysis (Neon)',
      thinking_level: 'Medium',
      deep_research_enabled: true,
      deep_research_available: true,
      foreground_unchanged: true,
      models: [
        { id: 'auto', label: 'Auto', tier: 'auto', selected: false },
        { id: 'neon', label: 'Deeper analysis (Neon)', tier: 'neon', selected: true }
      ],
      thinking_levels: [
        { id: 'low', label: 'Low', selected: false },
        { id: 'medium', label: 'Medium', selected: true }
      ]
    })),
    selectModel: vi.fn(async () => ({
      ok: true,
      process_instance_id: '1234:999',
      current_model: 'Code & complex work (Carbon)',
      thinking_level: 'High',
      deep_research_enabled: false,
      deep_research_available: true,
      foreground_unchanged: true,
      models: [
        { id: 'carbon', label: 'Code & complex work (Carbon)', tier: 'carbon', selected: true }
      ],
      thinking_levels: [{ id: 'high', label: 'High', selected: true }]
    })),
    toggleDeepResearch: vi.fn(async (p) => ({
      ok: true,
      process_instance_id: '1234:999',
      ui_mode: 'chat',
      page_view: 'chat',
      current_model: 'Auto',
      deep_research_enabled: p.desiredEnabled ?? true,
      deep_research_available: true,
      foreground_unchanged: true,
      models: [],
      thinking_levels: []
    })),
    setMode: vi.fn(async (p) => ({
      ok: true,
      process_instance_id: '1234:999',
      ui_mode: p.mode,
      page_view: p.mode,
      current_model: 'Deeper analysis (Neon)',
      deep_research_enabled: false,
      deep_research_available: true,
      foreground_unchanged: true,
      models: [{ id: 'neon', label: 'Deeper analysis (Neon)', tier: 'neon', selected: true }],
      thinking_levels: []
    })),
    clickCardAction: vi.fn(async () => ({
      ok: true,
      foreground_unchanged: true,
      transcript_fingerprint: 'fp-after'
    })),
    ...overrides
  }
}

describe('Stage 3A Gemini 桌面端纯净双锁控件与 4 类镜面卡片协议测试', () => {
  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })

  it('严格拦截持久授权词 Always allow/始终允许，且对第 4 类安全墙零暴露动作', () => {
    expect(isForbiddenGeminiCardActionName('Always allow')).toBe(true)
    expect(isForbiddenGeminiCardActionName('始终允许')).toBe(true)
    expect(isForbiddenGeminiCardActionName('Remember my choice')).toBe(true)
    expect(isForbiddenGeminiCardActionName('Start research')).toBe(false)

    const rawCards = [
      {
        fingerprint: 'card-fp-1',
        kind: 'sensitive_confirm',
        title: '高敏感权限确认',
        body: 'Allow tool access?',
        high_risk: true,
        actions: [
          { name: 'Always allow', label: 'Always allow', kind: 'primary' },
          { name: '始终允许', label: '始终允许', kind: 'primary' },
          { name: 'Allow once', label: 'Allow once', kind: 'primary' },
          { name: 'Cancel', label: 'Cancel', kind: 'secondary' }
        ]
      }
    ]

    const sanitized = normalizeWireInteractiveCards(rawCards, 'ok')
    expect(sanitized).toHaveLength(1)
    expect(sanitized[0]?.actions.map((a) => a.name)).toEqual(['Allow once', 'Cancel'])

    // 第 4 类安全墙下强制清空所有可点动作
    expect(normalizeWireInteractiveCards(rawCards, 'captcha')).toEqual([])
    expect(normalizeWireInteractiveCards(rawCards, 'auth_wall')).toEqual([])
    expect(normalizeWireInteractiveCards(rawCards, 'rate_limited')).toEqual([])
  })

  it('区分非对话页（Customize/Library/Settings），合并冗余双红卡为单条清晰状态', () => {
    const probe = makeBaseProbe({
      editor_found: false,
      editor_empty: false,
      in_chat_mode: false,
      page_view: 'non_chat_page',
      non_chat_page_name: 'Customize'
    })
    const evaluated = evaluateProbeHealthReport({
      now: 1000,
      probe,
      consentAccepted: true,
      quota: {
        hourlyUsed: 0,
        hourlyLimit: 15,
        dailyUsed: 0,
        dailyLimit: 40,
        cooldownRemainingMs: 0,
        inFlight: false
      },
      circuit: { tripped: false }
    })

    expect(evaluated.report.allPassed).toBe(false)
    expect(evaluated.report.circuitReason).toBe('non_chat_page')
    expect(evaluated.report.pageView).toBe('non_chat_page')
    expect(evaluated.report.nonChatPageName).toBe('Customize')
    const failedItems = evaluated.report.items.filter((item) => item.status === 'fail')
    expect(failedItems).toHaveLength(1)
    expect(failedItems[0]?.id).toBe('chat_mode')
    expect(failedItems[0]?.detail).toContain('Customize')
    const editorItem = evaluated.report.items.find((item) => item.id === 'editor_ready')
    expect(editorItem?.status).toBe('warn')
  })

  it('未授权时拒绝控件操作；授权后完整打通 listControls/selectModel/toggleDeepResearch/clickCardAction', async () => {
    const transport = makeMockTransport()
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir: makeTempDir(),
      platform: 'win32',
      transport
    })

    const unconsented = await engine.listControls()
    expect(unconsented.ok).toBe(false)
    if (!unconsented.ok) {
      expect(unconsented.code).toBe('consent_required')
    }

    await engine.acceptConsent()

    const listed = await engine.listControls('1234:999')
    expect(listed.ok).toBe(true)
    if (listed.ok) {
      expect(listed.controls.currentModel).toBe('Deeper analysis (Neon)')
      expect(listed.controls.deepResearchEnabled).toBe(true)
      expect(listed.foregroundUnchanged).toBe(true)
    }

    const selected = await engine.selectModel({
      expectedProcessInstanceId: '1234:999',
      modelTier: 'carbon',
      thinkingLevel: 'High'
    })
    expect(selected.ok).toBe(true)
    if (selected.ok) {
      expect(selected.controls.currentModel).toBe('Code & complex work (Carbon)')
      expect(selected.controls.thinkingLevel).toBe('High')
    }

    const toggled = await engine.toggleDeepResearch({
      expectedProcessInstanceId: '1234:999',
      desiredEnabled: true
    })
    expect(toggled.ok).toBe(true)

    const hiddenClick = await engine.clickCardAction({
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-1',
      buttonName: 'Start research',
      windowVisible: false
    })
    expect(hiddenClick.ok).toBe(false)
    if (!hiddenClick.ok) {
      expect(hiddenClick.code).toBe('window_not_visible')
    }

    const forbiddenClick = await engine.clickCardAction({
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-1',
      buttonName: 'Always allow',
      windowVisible: true
    })
    expect(forbiddenClick.ok).toBe(false)
    if (!forbiddenClick.ok) {
      expect(forbiddenClick.code).toBe('forbidden_action')
    }

    const okClick = await engine.clickCardAction({
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-1',
      buttonName: 'Submit',
      customInputText: 'Focus on Windows UIA',
      windowVisible: true
    })
    expect(okClick.ok).toBe(true)
    expect(transport.clickCardAction).toHaveBeenCalledWith({
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-1',
      buttonName: 'Submit',
      customInputText: 'Focus on Windows UIA'
    })
  })

  it('#9 控件操作挂起期间同步互斥 sendMessage 与并发 toggleDeepResearch，释放后恢复', async () => {
    let resolveSelect!: (value: BridgeControlsPayload) => void
    const pendingSelect = new Promise<BridgeControlsPayload>((resolve) => {
      resolveSelect = resolve
    })
    const transport = makeMockTransport({
      selectModel: vi.fn(() => pendingSelect)
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir: makeTempDir(),
      platform: 'win32',
      transport
    })
    await engine.acceptConsent()
    const gesture = engine.issueHumanGestureToken({
      sessionId: 'sess-lock',
      textDigest: 'a'.repeat(64),
      windowVisible: true
    })
    if (!gesture.ok) {
      throw new Error(gesture.message)
    }

    const selectPromise = engine.selectModel({
      expectedProcessInstanceId: '1234:999',
      modelTier: 'carbon'
    })

    const [concurrentSend, concurrentToggle] = await Promise.all([
      engine.sendMessage({
        sessionId: 'sess-lock',
        text: 'concurrent message',
        gestureToken: gesture.token,
        windowVisible: true
      }),
      engine.toggleDeepResearch({
        expectedProcessInstanceId: '1234:999',
        desiredEnabled: true
      })
    ])

    expect(concurrentSend.ok).toBe(false)
    if (!concurrentSend.ok) {
      expect(concurrentSend.code).toBe('single_flight_busy')
    }
    expect(concurrentToggle.ok).toBe(false)
    if (!concurrentToggle.ok) {
      expect(concurrentToggle.code).toBe('single_flight_busy')
    }
    expect(transport.prepareAndWrite).not.toHaveBeenCalled()
    expect(transport.invokeSendOnce).not.toHaveBeenCalled()
    expect(transport.toggleDeepResearch).not.toHaveBeenCalled()

    resolveSelect({
      ok: true,
      process_instance_id: '1234:999',
      current_model: 'Code & complex work (Carbon)',
      deep_research_enabled: false,
      deep_research_available: true,
      foreground_unchanged: true,
      models: [],
      thinking_levels: []
    })
    const selectRes = await selectPromise
    expect(selectRes.ok).toBe(true)

    const afterRelease = await engine.toggleDeepResearch({
      expectedProcessInstanceId: '1234:999',
      desiredEnabled: true
    })
    expect(afterRelease.ok).toBe(true)
    expect(transport.toggleDeepResearch).toHaveBeenCalledTimes(1)
  })

  it('#6 clickCardAction 按 sessionId 透传会话锚点指纹，并拦截进程实例不匹配与已冻结会话', async () => {
    const userDataDir = makeTempDir()
    const store = new GeminiDesktopBridgeStore({ userDataDir })
    const transport = makeMockTransport()
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      store,
      transport
    })
    await engine.acceptConsent()
    engine.setSessionAnchor('sess-a', {
      processInstanceId: '1234:999',
      transcriptFingerprint: 'fp-chat-a',
      boundAt: 1000
    })

    const matched = await engine.clickCardAction({
      sessionId: 'sess-a',
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-a',
      buttonName: 'Start research',
      windowVisible: true
    })
    expect(matched.ok).toBe(true)
    expect(transport.clickCardAction).toHaveBeenCalledTimes(1)
    expect(transport.clickCardAction).toHaveBeenCalledWith({
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-a',
      buttonName: 'Start research',
      expectedTranscriptFingerprint: 'fp-chat-a'
    })

    const mismatchedPid = await engine.clickCardAction({
      sessionId: 'sess-a',
      expectedProcessInstanceId: '9999:000',
      expectedCardFingerprint: 'fp-card-a',
      buttonName: 'Start research',
      windowVisible: true
    })
    expect(mismatchedPid.ok).toBe(false)
    if (!mismatchedPid.ok) {
      expect(mismatchedPid.code).toBe('session_switched')
    }
    expect(transport.clickCardAction).toHaveBeenCalledTimes(1)

    await store.freezeSession('sess-a', 'window_switched', 2000)
    const frozen = await engine.clickCardAction({
      sessionId: 'sess-a',
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'fp-card-a',
      buttonName: 'Start research',
      windowVisible: true
    })
    expect(frozen.ok).toBe(false)
    if (!frozen.ok) {
      expect(frozen.code).toBe('session_frozen')
    }
    expect(transport.clickCardAction).toHaveBeenCalledTimes(1)
  })

  it('热修回归 1：sendMessage 在异步获取跨进程锁期间同步占锁，阻断并发 selectModel 且失败时释放锁', async () => {
    const userDataDir = makeTempDir()
    const store = new GeminiDesktopBridgeStore({ userDataDir })
    let releaseCrossLock!: (acquired: boolean) => void
    const acquireSpy = vi.spyOn(store, 'acquireCrossProcessLock').mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          releaseCrossLock = resolve
        })
    )
    const transport = makeMockTransport()
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir,
      platform: 'win32',
      store,
      transport
    })
    await engine.acceptConsent()
    const gesture = engine.issueHumanGestureToken({
      sessionId: 'sess-reverse',
      textDigest: 'b'.repeat(64),
      windowVisible: true
    })
    if (!gesture.ok) {
      throw new Error(gesture.message)
    }

    const sendPromise = engine.sendMessage({
      sessionId: 'sess-reverse',
      text: 'reverse race message',
      gestureToken: gesture.token,
      windowVisible: true
    })
    const concurrentSelect = await engine.selectModel({
      expectedProcessInstanceId: '1234:999',
      modelTier: 'carbon'
    })
    expect(concurrentSelect.ok).toBe(false)
    if (!concurrentSelect.ok) {
      expect(concurrentSelect.code).toBe('single_flight_busy')
    }
    expect(transport.selectModel).not.toHaveBeenCalled()

    releaseCrossLock(false)
    const sendRes = await sendPromise
    expect(sendRes.ok).toBe(false)
    expect(acquireSpy).toHaveBeenCalledTimes(1)

    const afterRelease = await engine.selectModel({
      expectedProcessInstanceId: '1234:999',
      modelTier: 'carbon'
    })
    expect(afterRelease.ok).toBe(true)
    expect(transport.selectModel).toHaveBeenCalledTimes(1)
  })

  it('热修回归 2：listControls 同步状态事件在释放 controlLockHeld 后广播，最终事件与引擎均为空闲', async () => {
    const transport = makeMockTransport()
    const events: boolean[] = []
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir: makeTempDir(),
      platform: 'win32',
      transport,
      onEvent: (event) => {
        if (event.type === 'status_changed') {
          events.push(event.snapshot.quota.inFlight)
        }
      }
    })
    await engine.acceptConsent()
    await engine.runHealthCheck()
    events.length = 0

    const res = await engine.listControls('1234:999')
    expect(res.ok).toBe(true)
    expect(events.length).toBeGreaterThan(0)
    expect(events.at(-1)).toBe(false)
    expect((await engine.getStatus()).quota.inFlight).toBe(false)
  })

  it('Stage 1B 回归：支持对话/工作模式切换 setMode、工作模式下放通控件与卡片、单飞忙碌期锁定切换', async () => {
    let releaseSetMode!: () => void
    const setModeGate = new Promise<void>((resolve) => {
      releaseSetMode = resolve
    })
    const transport = makeMockTransport({
      probe: vi.fn(async () =>
        makeBaseProbe({
          in_chat_mode: false,
          is_task_mode: true,
          chat_button_state: 'off',
          task_button_state: 'on',
          page_view: 'task'
        })
      ),
      setMode: vi.fn(async (p) => {
        await setModeGate
        return {
          ok: true,
          process_instance_id: '1234:999',
          ui_mode: p.mode,
          page_view: p.mode,
          current_model: 'Deeper analysis (Neon)',
          deep_research_enabled: false,
          deep_research_available: true,
          foreground_unchanged: true,
          models: [{ id: 'neon', label: 'Deeper analysis (Neon)', tier: 'neon', selected: true }],
          thinking_levels: []
        }
      })
    })
    const engine = new GeminiDesktopBridgeEngine({
      userDataDir: makeTempDir(),
      platform: 'win32',
      transport
    })
    await engine.acceptConsent()
    const health = await engine.runHealthCheck()
    expect(health.allPassed).toBe(true)
    expect(health.pageView).toBe('task')

    // 工作模式下控件查询与镜面卡片点击应正常放通
    const controlsInTask = await engine.listControls('1234:999')
    expect(controlsInTask.ok).toBe(true)
    const cardRes = await engine.clickCardAction({
      expectedProcessInstanceId: '1234:999',
      expectedCardFingerprint: 'card-fp-task',
      buttonName: 'Allow once',
      windowVisible: true
    })
    expect(cardRes.ok).toBe(true)

    // 切模式持锁期间并发切换与发送应一律返回 single_flight_busy
    const switchPromise = engine.setMode({ expectedProcessInstanceId: '1234:999', mode: 'chat' })
    const concurrentSwitch = await engine.setMode({
      expectedProcessInstanceId: '1234:999',
      mode: 'task'
    })
    expect(concurrentSwitch.ok).toBe(false)
    if (!concurrentSwitch.ok) {
      expect(concurrentSwitch.code).toBe('single_flight_busy')
    }

    releaseSetMode()
    const switched = await switchPromise
    expect(switched.ok).toBe(true)
    if (switched.ok) {
      expect(switched.controls.uiMode).toBe('chat')
      expect(switched.controls.pageView).toBe('chat')
    }
    const statusAfter = await engine.getStatus()
    expect(statusAfter.lastHealth?.pageView).toBe('chat')
  })
})
