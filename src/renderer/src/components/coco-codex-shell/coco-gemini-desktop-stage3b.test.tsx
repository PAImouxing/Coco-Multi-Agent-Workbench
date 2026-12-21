// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION,
  type GeminiDesktopControlsSnapshot,
  type GeminiDesktopInteractiveCard,
  type GeminiDesktopStatusSnapshot
} from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import {
  applyBridgeStatusSnapshot,
  handleGeminiDesktopBridgeEvent,
  useCocoGeminiDesktopBridgeStore
} from './coco-gemini-desktop-bridge-events'
import {
  clickGeminiDesktopCardAction,
  refreshGeminiDesktopControls,
  selectGeminiDesktopModel,
  setGeminiDesktopMode,
  toggleGeminiDesktopDeepResearch
} from './coco-gemini-desktop-controls-client'
import {
  formatGeminiDesktopPromptWithContext,
  readFileAsGeminiTextContext,
  useGeminiDesktopTextAttachmentsStore
} from './coco-gemini-text-context'
import {
  CocoGeminiDesktopLeftControls,
  CocoGeminiDesktopModelPicker
} from './CocoGeminiDesktopComposerControls'
import { CocoGeminiInteractiveCards } from './CocoGeminiInteractiveCards'
import { CocoGeminiDesktopStatusBar } from './CocoGeminiDesktopStatusBar'
import { CocoGeminiDesktopRiskModal } from './CocoGeminiDesktopRiskModal'
import { CocoGeminiDesktopHealthCard } from './CocoGeminiDesktopHealthCard'
import { resolveGeminiDesktopRemediation } from './coco-gemini-desktop-remediation'

function buildControls(): GeminiDesktopControlsSnapshot {
  return {
    processInstanceId: '2026:100',
    currentModel: 'Neon',
    models: [
      { id: 'auto', label: 'Auto', tier: 'auto', selected: false },
      { id: 'neon', label: 'Neon', tier: 'neon', selected: true },
      { id: 'carbon', label: 'Carbon', tier: 'carbon', selected: false }
    ],
    thinkingLevel: 'High',
    thinkingLevels: [
      { id: 'low', label: 'Low', selected: false },
      { id: 'high', label: 'High', selected: true }
    ],
    deepResearchEnabled: false,
    deepResearchAvailable: true,
    foregroundUnchanged: true
  }
}

function buildStatus(
  overrides?: Partial<GeminiDesktopStatusSnapshot>
): GeminiDesktopStatusSnapshot {
  return {
    platform: 'win32',
    consent: { accepted: true, version: GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION, acceptedAt: 1 },
    quota: {
      hourlyUsed: 1,
      hourlyLimit: 15,
      dailyUsed: 2,
      dailyLimit: 40,
      cooldownRemainingMs: 0,
      inFlight: false
    },
    circuit: { tripped: false },
    lastHealth: {
      checkedAt: Date.now(),
      allPassed: true,
      items: [],
      safetyState: 'ok',
      barState: 'ready',
      summary: 'OK',
      processInstanceId: '2026:100'
    },
    barState: 'ready',
    unknownSendSessionIds: [],
    ...overrides
  }
}

afterEach(() => {
  cleanup()
  useCocoGeminiDesktopBridgeStore.getState().resetForTests()
  useGeminiDesktopTextAttachmentsStore.getState().resetForTests()
  vi.restoreAllMocks()
})

describe('Stage 3B: Gemini 桌面端渲染层控件与状态同步', () => {
  it('模型下拉首次展开按需调 listControls，选模型与 Thinking level 调 selectModel；Deep research 胶囊可切换', async () => {
    const onRefresh = vi.fn()
    const onSelect = vi.fn()
    const onToggleDr = vi.fn()
    const onOpenOfficial = vi.fn()
    const onPickFiles = vi.fn()

    const { rerender } = render(
      <div>
        <CocoGeminiDesktopLeftControls
          deepResearchEnabled={false}
          onPickTextFiles={onPickFiles}
          onToggleDeepResearch={onToggleDr}
          onOpenOfficialApp={onOpenOfficial}
        />
        <CocoGeminiDesktopModelPicker
          controls={null}
          detectedModel="Auto"
          onRefreshControls={onRefresh}
          onSelectModel={onSelect}
        />
      </div>
    )

    fireEvent.click(screen.getByTestId('gemini-desktop-add-text-file'))
    expect(onPickFiles).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('gemini-desktop-deep-research-toggle'))
    expect(onToggleDr).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('gemini-desktop-open-official'))
    expect(onOpenOfficial).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('gemini-desktop-model-trigger'))
    expect(onRefresh).toHaveBeenCalledTimes(1)

    rerender(
      <div>
        <CocoGeminiDesktopLeftControls
          deepResearchEnabled={false}
          onPickTextFiles={onPickFiles}
          onToggleDeepResearch={onToggleDr}
          onOpenOfficialApp={onOpenOfficial}
        />
        <CocoGeminiDesktopModelPicker
          controls={buildControls()}
          onRefreshControls={onRefresh}
          onSelectModel={onSelect}
        />
      </div>
    )
    expect(screen.getByTestId('gemini-desktop-model-trigger').textContent).toContain('Neon · High')
    fireEvent.click(screen.getByText('Carbon'))
    expect(onSelect).toHaveBeenCalledWith({ modelLabel: 'Carbon', modelTier: 'carbon' })

    fireEvent.click(screen.getByTestId('gemini-desktop-model-trigger'))
    fireEvent.click(screen.getByText('Low'))
    expect(onSelect).toHaveBeenCalledWith({ thinkingLevel: 'Low' })
  })

  it('文本上下文支持代码/文本截断保护，严格拦截图片与二进制文件，准确计入 8000 字总上限', async () => {
    const png = new File(['fake-png'], 'shot.png', { type: 'image/png' })
    const imgRes = await readFileAsGeminiTextContext({
      file: png,
      existingDraft: '',
      existingAttachments: []
    })
    expect(imgRes.ok).toBe(false)

    const longCode = new File(['const a = 1;\n'.repeat(1000)], 'big.ts', { type: 'text/plain' })
    const codeRes = await readFileAsGeminiTextContext({
      file: longCode,
      existingDraft: '请审查',
      existingAttachments: [],
      maxChars: 400
    })
    expect(codeRes.ok).toBe(true)
    if (codeRes.ok) {
      expect(codeRes.attachment.truncated).toBe(true)
      const composed = formatGeminiDesktopPromptWithContext('请审查', [codeRes.attachment], 400)
      expect(composed.overLimit).toBe(false)
      expect(composed.text).toContain('[文件：big.ts]')
    }
  })

  it('客户端控制方法与 interactive_cards 事件正确同步 store，并拦截 Always allow', async () => {
    const shell = useCocoCodexShellStore.getState()
    const sess = shell.createSession({ agentId: 'gemini-desktop' })
    const listControls = vi.fn().mockResolvedValue({
      ok: true,
      controls: buildControls(),
      foregroundUnchanged: true
    })
    const selectModel = vi.fn().mockResolvedValue({
      ok: true,
      controls: { ...buildControls(), currentModel: 'Carbon' },
      foregroundUnchanged: true
    })
    const toggleDeepResearch = vi.fn().mockResolvedValue({
      ok: true,
      controls: { ...buildControls(), deepResearchEnabled: true },
      foregroundUnchanged: true
    })
    const clickCardAction = vi.fn().mockResolvedValue({ ok: true, foregroundUnchanged: true })
    const getStatus = vi.fn().mockResolvedValue(buildStatus())

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          listControls,
          selectModel,
          toggleDeepResearch,
          clickCardAction,
          getStatus
        }
      }
    })

    await refreshGeminiDesktopControls()
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.currentModel).toBe('Neon')

    await selectGeminiDesktopModel({ modelLabel: 'Carbon', modelTier: 'carbon' })
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.currentModel).toBe('Carbon')

    await toggleGeminiDesktopDeepResearch({ desiredEnabled: true })
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.deepResearchEnabled).toBe(true)

    handleGeminiDesktopBridgeEvent({
      type: 'interactive_cards',
      sessionId: sess.id,
      processInstanceId: '2026:100',
      cards: [
        {
          fingerprint: 'fp-plan-1',
          kind: 'research_plan',
          title: 'Deep research 计划',
          body: '',
          steps: ['检索资料', '汇总结论'],
          actions: [{ name: 'Start research', label: '开始研究', kind: 'primary' }]
        }
      ]
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardsBySession[sess.id]
    ).toHaveLength(1)

    const forbidden = await clickGeminiDesktopCardAction({
      sessionId: sess.id,
      cardFingerprint: 'fp-plan-1',
      buttonName: 'Always allow'
    })
    expect(forbidden.ok).toBe(false)
    expect(clickCardAction).not.toHaveBeenCalled()

    const okRes = await clickGeminiDesktopCardAction({
      sessionId: sess.id,
      cardFingerprint: 'fp-plan-1',
      buttonName: 'Start research'
    })
    expect(okRes.ok).toBe(true)
    expect(clickCardAction).toHaveBeenCalledWith({
      expectedProcessInstanceId: '2026:100',
      expectedCardFingerprint: 'fp-plan-1',
      buttonName: 'Start research',
      sessionId: sess.id
    })

    const explicitSessionRes = await clickGeminiDesktopCardAction({
      sessionId: 's1',
      processInstanceId: '2026:100',
      cardFingerprint: 'fp-plan-s1',
      buttonName: 'Start research'
    })
    expect(explicitSessionRes.ok).toBe(true)
    expect(clickCardAction).toHaveBeenCalledWith({
      expectedProcessInstanceId: '2026:100',
      expectedCardFingerprint: 'fp-plan-s1',
      buttonName: 'Start research',
      sessionId: 's1'
    })
  })
})

describe('Stage 3B: 4 类镜面弹窗、非对话页去重与 RiskModal 旧版本标签清理', () => {
  it('完整渲染研究计划、结构化多选问答（含自定义输入提交）、轻量提示与高敏确认卡（过滤 Always allow，全部按钮带手势 class）', async () => {
    const onClickCardAction = vi.fn().mockResolvedValue(undefined)
    const onOpenOfficialApp = vi.fn()
    const cards: GeminiDesktopInteractiveCard[] = [
      {
        fingerprint: 'fp-plan',
        kind: 'research_plan',
        title: '调研计划',
        body: '',
        steps: ['步骤一', '步骤二'],
        actions: [
          { name: 'Edit plan', label: '修改计划', kind: 'secondary' },
          { name: 'Start research', label: '开始研究', kind: 'primary' }
        ]
      },
      {
        fingerprint: 'fp-q',
        kind: 'structured_question',
        title: 'Waiting for your answer',
        body: '请选择输出范围',
        allowsCustomInput: true,
        customInputPlaceholder: 'Add something else',
        actions: [
          { name: 'Option 1', label: '仅核心结论', kind: 'option', index: 1 },
          { name: 'Submit', label: 'Submit', kind: 'submit' }
        ]
      },
      {
        fingerprint: 'fp-notice',
        kind: 'dismissible_notice',
        title: '提示',
        body: '已启用新功能',
        actions: [{ name: 'Dismiss', label: '知道了', kind: 'dismiss' }]
      },
      {
        fingerprint: 'fp-risk',
        kind: 'sensitive_confirm',
        title: '高敏操作确认',
        body: '是否允许访问外部工具',
        highRisk: true,
        actions: [
          { name: 'Always allow', label: '始终允许', kind: 'primary' },
          { name: 'Allow once', label: '仅允许本次', kind: 'secondary' }
        ]
      }
    ]

    render(
      <CocoGeminiInteractiveCards
        cards={cards}
        safetyState="ok"
        onClickCardAction={onClickCardAction}
        onOpenOfficialApp={onOpenOfficialApp}
      />
    )

    expect(screen.getByTestId('gemini-research-plan-card').textContent).toContain('步骤一')
    expect(screen.getByTestId('gemini-dismissible-notice-card').textContent).toContain(
      '已启用新功能'
    )
    expect(screen.queryByText('始终允许')).toBeNull()
    expect(screen.getByText('仅允许本次').className).toContain('coco-v2-gemini-card-action-btn')

    const startBtn = screen.getByText('开始研究')
    expect(startBtn.className).toContain('coco-v2-gemini-card-action-btn')
    fireEvent.click(startBtn)
    await waitFor(() => {
      expect(onClickCardAction).toHaveBeenCalledWith({
        cardFingerprint: 'fp-plan',
        buttonName: 'Start research',
        actionKind: 'primary'
      })
    })

    const input = screen.getByTestId('gemini-card-custom-input')
    fireEvent.change(input, { target: { value: '加上性能对比' } })
    fireEvent.click(screen.getByTestId('gemini-card-submit-btn'))
    await waitFor(() => {
      expect(onClickCardAction).toHaveBeenCalledWith({
        cardFingerprint: 'fp-q',
        buttonName: 'Submit',
        actionKind: 'submit',
        customInputText: '加上性能对比'
      })
    })
  })

  it('第 4 类安全墙仅展示状态红卡与打开官方桌面端（零代点按钮），StatusBar 不重复叠红卡；非对话页仅展示单条清晰提示', () => {
    const onOpenOfficial = vi.fn()
    const captchaStatus = buildStatus({
      barState: 'tripped_or_not_ready',
      circuit: { tripped: true, reasonCode: 'captcha', message: '检测到人机校验' },
      lastHealth: {
        checkedAt: Date.now(),
        allPassed: false,
        items: [],
        safetyState: 'captcha',
        barState: 'tripped_or_not_ready',
        summary: '检测到人机校验'
      }
    })
    const { rerender } = render(
      <div>
        <CocoGeminiDesktopStatusBar
          status={captchaStatus}
          consentAccepted={true}
          checkingHealth={false}
          isStreaming={false}
          cooldownRemainingSec={0}
          elapsedSec={0}
          unknownSendResult={false}
          onOpenRiskModal={vi.fn()}
          onOpenHealthModal={vi.fn()}
          onRecheck={vi.fn()}
          onRevokeConsent={vi.fn()}
          onStopGeneration={vi.fn()}
          onOpenOfficialApp={onOpenOfficial}
        />
        <CocoGeminiInteractiveCards
          cards={[
            {
              fingerprint: 'fp-ignore',
              kind: 'dismissible_notice',
              title: '应被拦截',
              body: '安全墙期间禁展示动作',
              actions: [{ name: 'OK', label: '确定', kind: 'primary' }]
            }
          ]}
          safetyState="captcha"
          circuitReason="captcha"
          onClickCardAction={vi.fn().mockResolvedValue(undefined)}
          onOpenOfficialApp={onOpenOfficial}
        />
      </div>
    )
    expect(screen.queryByTestId('gemini-bridge-bar')).toBeNull()
    expect(screen.getByTestId('gemini-safety-wall-card').getAttribute('data-safety-kind')).toBe(
      'captcha'
    )
    expect(screen.queryByText('确定')).toBeNull()
    fireEvent.click(screen.getByTestId('gemini-safety-open-official'))
    expect(onOpenOfficial).toHaveBeenCalledTimes(1)

    const nonChatStatus = buildStatus({
      barState: 'tripped_or_not_ready',
      circuit: { tripped: false },
      lastHealth: {
        checkedAt: Date.now(),
        allPassed: false,
        items: [
          { id: 'chat_mode', label: '对话页', status: 'fail', detail: '当前停留在 Settings' },
          { id: 'editor_ready', label: '输入框', status: 'warn', detail: '待切回对话页' }
        ],
        pageView: 'non_chat_page',
        nonChatPageName: 'Settings',
        safetyState: 'ok',
        barState: 'tripped_or_not_ready',
        summary: '当前停留在 Settings'
      }
    })
    rerender(
      <CocoGeminiDesktopStatusBar
        status={nonChatStatus}
        consentAccepted={true}
        checkingHealth={false}
        isStreaming={false}
        cooldownRemainingSec={0}
        elapsedSec={0}
        unknownSendResult={false}
        onOpenRiskModal={vi.fn()}
        onOpenHealthModal={vi.fn()}
        onRecheck={vi.fn()}
        onRevokeConsent={vi.fn()}
        onStopGeneration={vi.fn()}
        onOpenOfficialApp={onOpenOfficial}
      />
    )
    const bar = screen.getByTestId('gemini-bridge-bar')
    expect(bar.getAttribute('data-non-chat-page')).toBe('true')
    expect(bar.textContent).toContain('Settings')
    expect(bar.textContent).not.toContain('2 项未通过')
  })

  it('CocoGeminiDesktopRiskModal 标题已移除旧版本标签 v1.2.31-wave2b-send', async () => {
    render(
      <CocoGeminiDesktopRiskModal
        open={true}
        mode="health"
        detectDesktopInstalled={vi.fn().mockResolvedValue({ installed: true, platform: 'win32' })}
        onRunHealthCheck={vi.fn().mockResolvedValue(null)}
        onRevokeConsent={vi.fn()}
        onClose={vi.fn()}
        onConfirmRisk={vi.fn()}
      />
    )
    await waitFor(() => {
      expect(screen.getByTestId('gemini-desktop-probe-status').textContent).toContain('已检测到')
    })
    expect(screen.getByTestId('gemini-risk-modal').textContent).not.toContain(
      GEMINI_DESKTOP_BRIDGE_CONSENT_VERSION
    )
  })

  it('R1 回归 #3/#5/#6/#7：non_chat_page 禁卡片而 task 工作模式放通卡片、option 保留卡片并同步重扫结果、旧会话 PID 不被覆盖且 frozen 清理、旧 checkedAt 不回滚 Deep research', async () => {
    // 1B 放通工作模式：仅 pageView === 'non_chat_page' 屏蔽交互卡片，pageView === 'task' 允许展示授权/问答卡
    const sampleCard: GeminiDesktopInteractiveCard = {
      fingerprint: 'fp-opt-1',
      kind: 'structured_question',
      title: 'Waiting for your answer',
      body: '选择输出形式',
      actions: [
        { name: 'Option 1', label: '选项 A', kind: 'option', index: 1, selected: false },
        { name: 'Option 2', label: '选项 B', kind: 'option', index: 2, selected: true },
        { name: 'Submit', label: 'Submit', kind: 'submit' }
      ]
    }
    const onClickCardAction = vi.fn().mockResolvedValue(undefined)
    const { rerender } = render(
      <CocoGeminiInteractiveCards
        cards={[sampleCard]}
        pageView="non_chat_page"
        safetyState="ok"
        onClickCardAction={onClickCardAction}
        onOpenOfficialApp={vi.fn()}
      />
    )
    expect(screen.queryByTestId('gemini-structured-question-card')).toBeNull()

    rerender(
      <CocoGeminiInteractiveCards
        cards={[sampleCard]}
        pageView="task"
        safetyState="ok"
        onClickCardAction={onClickCardAction}
        onOpenOfficialApp={vi.fn()}
      />
    )
    expect(screen.getByTestId('gemini-structured-question-card')).not.toBeNull()

    // #5: 正常对话页渲染 option 的 data-selected/aria-pressed，并透传 actionKind: 'option'
    rerender(
      <CocoGeminiInteractiveCards
        cards={[sampleCard]}
        pageView="chat"
        safetyState="ok"
        onClickCardAction={onClickCardAction}
        onOpenOfficialApp={vi.fn()}
      />
    )
    const opt1Btn = screen.getByText('选项 A').closest('button')!
    const opt2Btn = screen.getByText('选项 B').closest('button')!
    expect(opt1Btn.getAttribute('data-selected')).toBe('false')
    expect(opt1Btn.getAttribute('aria-pressed')).toBe('false')
    expect(opt2Btn.getAttribute('data-selected')).toBe('true')
    expect(opt2Btn.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(opt1Btn)
    await waitFor(() => {
      expect(onClickCardAction).toHaveBeenCalledWith({
        cardFingerprint: 'fp-opt-1',
        buttonName: 'Option 1',
        actionKind: 'option'
      })
    })

    // #5 + #6 + #7: 客户端状态机测谎仪
    const sess = useCocoCodexShellStore.getState().createSession({ agentId: 'gemini-desktop' })
    const updatedCard: GeminiDesktopInteractiveCard = {
      ...sampleCard,
      fingerprint: 'fp-opt-2',
      actions: [
        { name: 'Option 1', label: '选项 A', kind: 'option', index: 1, selected: true },
        { name: 'Option 2', label: '选项 B', kind: 'option', index: 2, selected: false },
        { name: 'Submit', label: 'Submit', kind: 'submit' }
      ]
    }
    const clickCardAction = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, interactiveCards: [updatedCard] })
      .mockResolvedValueOnce({ ok: true })
    const toggleDeepResearch = vi.fn().mockResolvedValue({
      ok: true,
      controls: { ...buildControls(), deepResearchEnabled: true }
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          clickCardAction,
          toggleDeepResearch,
          getStatus: vi.fn().mockResolvedValue(buildStatus())
        }
      }
    })

    // 绑定会话级卡片与旧 PID 2026:100
    handleGeminiDesktopBridgeEvent({
      type: 'interactive_cards',
      sessionId: sess.id,
      processInstanceId: '2026:100',
      cards: [sampleCard]
    })
    // 新体检快照携带新 PID 2026:200：只能更新 controlsProcessId，绝不篡改会话级卡片 PID
    applyBridgeStatusSnapshot(
      buildStatus({
        lastHealth: {
          checkedAt: Date.now() - 5_000,
          allPassed: true,
          items: [],
          processInstanceId: '2026:200',
          deepResearchEnabled: false,
          safetyState: 'ok',
          barState: 'ready',
          summary: 'ok'
        }
      })
    )
    expect(useCocoGeminiDesktopBridgeStore.getState().controlsProcessId).toBe('2026:200')
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardProcessBySession[sess.id]
    ).toBe('2026:100')

    // 点击 option 必须仍用会话绑定 PID 2026:100，并同步 res.interactiveCards 而不清空卡片
    const optRes = await clickGeminiDesktopCardAction({
      sessionId: sess.id,
      cardFingerprint: 'fp-opt-1',
      buttonName: 'Option 1',
      actionKind: 'option'
    })
    expect(optRes.ok).toBe(true)
    expect(clickCardAction).toHaveBeenNthCalledWith(1, {
      expectedProcessInstanceId: '2026:100',
      expectedCardFingerprint: 'fp-opt-1',
      buttonName: 'Option 1',
      sessionId: sess.id
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardsBySession[sess.id]?.[0]
        ?.fingerprint
    ).toBe('fp-opt-2')

    // 若后端未返回 interactiveCards，点击 option 仍必须保留卡片等待用户点 Submit
    await clickGeminiDesktopCardAction({
      sessionId: sess.id,
      cardFingerprint: 'fp-opt-2',
      buttonName: 'Option 2',
      actionKind: 'option'
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardsBySession[sess.id]
    ).toHaveLength(1)

    // #6: session_frozen / send_unknown / error 均必须同步清空该会话的卡片与 PID 绑定
    handleGeminiDesktopBridgeEvent({
      type: 'session_frozen',
      sessionId: sess.id,
      reason: 'process_restarted'
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardsBySession[sess.id]
    ).toBeUndefined()
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardProcessBySession[sess.id]
    ).toBeUndefined()

    handleGeminiDesktopBridgeEvent({
      type: 'interactive_cards',
      sessionId: sess.id,
      processInstanceId: '2026:100',
      cards: [sampleCard]
    })
    handleGeminiDesktopBridgeEvent({
      type: 'error',
      requestId: 'req-err-1',
      sessionId: sess.id,
      code: 'confirm_card',
      message: '检测到权限确认卡已熔断',
      trippedCircuit: true
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardsBySession[sess.id]
    ).toBeUndefined()
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardProcessBySession[sess.id]
    ).toBeUndefined()

    handleGeminiDesktopBridgeEvent({
      type: 'interactive_cards',
      sessionId: sess.id,
      processInstanceId: '2026:100',
      cards: [sampleCard]
    })
    handleGeminiDesktopBridgeEvent({
      type: 'send_unknown',
      requestId: 'req-unk-1',
      sessionId: sess.id,
      message: '结果未知'
    })
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardsBySession[sess.id]
    ).toBeUndefined()
    expect(
      useCocoGeminiDesktopBridgeStore.getState().interactiveCardProcessBySession[sess.id]
    ).toBeUndefined()

    // #7: 同实例切换 Deep research=true 后，更旧 checkedAt 的体检快照绝不回滚覆盖 deepResearchEnabled
    useCocoGeminiDesktopBridgeStore.setState({
      controls: buildControls(),
      controlsUpdatedAt: 1_000,
      controlsProcessId: '2026:100'
    })
    await toggleGeminiDesktopDeepResearch({ desiredEnabled: true })
    const updatedAtAfterToggle = useCocoGeminiDesktopBridgeStore.getState().controlsUpdatedAt
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.deepResearchEnabled).toBe(true)

    applyBridgeStatusSnapshot(
      buildStatus({
        lastHealth: {
          checkedAt: updatedAtAfterToggle - 10,
          allPassed: true,
          items: [],
          processInstanceId: '2026:100',
          deepResearchEnabled: false,
          safetyState: 'ok',
          barState: 'ready',
          summary: 'stale health'
        }
      })
    )
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.deepResearchEnabled).toBe(true)

    // 同实例更新鲜 checkedAt 的体检快照才允许同步更新
    applyBridgeStatusSnapshot(
      buildStatus({
        lastHealth: {
          checkedAt: updatedAtAfterToggle + 100,
          allPassed: true,
          items: [],
          processInstanceId: '2026:100',
          deepResearchEnabled: false,
          safetyState: 'ok',
          barState: 'ready',
          summary: 'fresh health'
        }
      })
    )
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.deepResearchEnabled).toBe(false)

    // Codex R1 #7：桌面端重启更换新进程实例（2026:100 -> 2026:300）时立即清空旧模型与档位，
    // 新实例读取返回空列表或失败时绝不残留旧实例模型
    applyBridgeStatusSnapshot(
      buildStatus({
        lastHealth: {
          checkedAt: updatedAtAfterToggle + 200,
          allPassed: true,
          items: [],
          processInstanceId: '2026:300',
          deepResearchEnabled: false,
          safetyState: 'ok',
          barState: 'ready',
          summary: 'new instance'
        }
      })
    )
    expect(useCocoGeminiDesktopBridgeStore.getState().controls).toBeNull()
    expect(useCocoGeminiDesktopBridgeStore.getState().controlsProcessId).toBe('2026:300')

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          listControls: vi.fn().mockResolvedValue({
            ok: true,
            controls: {
              processInstanceId: '2026:300',
              currentModel: '',
              models: [],
              thinkingLevels: [],
              deepResearchEnabled: false,
              deepResearchAvailable: false,
              foregroundUnchanged: true
            }
          })
        }
      }
    })
    await refreshGeminiDesktopControls('2026:300')
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.models).toEqual([])
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.currentModel).toBe('')
  })
})

describe('Stage 3: 真实模型列表、工作模式切换与折叠诊断详情', () => {
  it('模型列表为空时不展示写死假模型，展示「重新读取模型」按钮，且切模型后回读确认', async () => {
    const onRefresh = vi.fn()
    render(
      <CocoGeminiDesktopModelPicker
        controls={null}
        onRefreshControls={onRefresh}
        onSelectModel={vi.fn()}
      />
    )
    expect(screen.getByTestId('gemini-desktop-model-trigger').textContent).toContain('未读取模型')
    fireEvent.click(screen.getByTestId('gemini-desktop-model-trigger'))
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('gemini-desktop-model-empty').textContent).toContain(
      '未读取到桌面端模型'
    )
    expect(screen.queryByText('Helium')).toBeNull()
    expect(screen.queryByText('Carbon')).toBeNull()
    fireEvent.click(screen.getByTestId('gemini-desktop-reload-models'))
    expect(onRefresh).toHaveBeenCalledTimes(2)

    const selectModel = vi.fn().mockResolvedValue({
      ok: true,
      controls: { ...buildControls(), currentModel: 'Neon' },
      foregroundUnchanged: true
    })
    const listControls = vi.fn().mockResolvedValue({
      ok: true,
      controls: { ...buildControls(), currentModel: 'Carbon' },
      foregroundUnchanged: true
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          selectModel,
          listControls,
          getStatus: vi.fn().mockResolvedValue(buildStatus())
        }
      }
    })
    await selectGeminiDesktopModel({ modelLabel: 'Carbon', modelTier: 'carbon' })
    expect(listControls).toHaveBeenCalledTimes(1)
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.currentModel).toBe('Carbon')
  })

  it('独立对话/工作模式切换器可调用 setMode，生成期间锁定模式与模型切换', async () => {
    const onSetMode = vi.fn()
    const { rerender } = render(
      <div>
        <CocoGeminiDesktopLeftControls
          uiMode="chat"
          deepResearchEnabled={false}
          isStreaming={false}
          onPickTextFiles={vi.fn()}
          onSetMode={onSetMode}
          onToggleDeepResearch={vi.fn()}
          onOpenOfficialApp={vi.fn()}
        />
        <CocoGeminiDesktopModelPicker
          controls={buildControls()}
          disabled={false}
          onRefreshControls={vi.fn()}
          onSelectModel={vi.fn()}
        />
      </div>
    )
    fireEvent.click(screen.getByTestId('gemini-desktop-mode-task'))
    expect(onSetMode).toHaveBeenCalledWith('task')

    rerender(
      <div>
        <CocoGeminiDesktopLeftControls
          uiMode="task"
          deepResearchEnabled={false}
          isStreaming={true}
          onPickTextFiles={vi.fn()}
          onSetMode={onSetMode}
          onToggleDeepResearch={vi.fn()}
          onOpenOfficialApp={vi.fn()}
        />
        <CocoGeminiDesktopModelPicker
          controls={buildControls()}
          disabled={true}
          onRefreshControls={vi.fn()}
          onSelectModel={vi.fn()}
        />
      </div>
    )
    expect(screen.getByTestId('gemini-desktop-mode-chat')).toHaveProperty('disabled', true)
    expect(screen.getByTestId('gemini-desktop-mode-task')).toHaveProperty('disabled', true)
    expect(screen.getByTestId('gemini-desktop-model-trigger')).toHaveProperty('disabled', true)

    const setMode = vi.fn().mockResolvedValue({
      ok: true,
      controls: { ...buildControls(), uiMode: 'task', pageView: 'task' },
      foregroundUnchanged: true
    })
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        geminiDesktop: {
          setMode,
          getStatus: vi.fn().mockResolvedValue(buildStatus())
        }
      }
    })
    const res = await setGeminiDesktopMode({ mode: 'task' })
    expect(res.ok).toBe(true)
    expect(useCocoGeminiDesktopBridgeStore.getState().controls?.uiMode).toBe('task')
  })

  it('7 项体检默认折叠为诊断详情，按失败原因精准给出单步可执行修复动作', () => {
    const failReport = {
      checkedAt: Date.now(),
      allPassed: false,
      items: [
        {
          id: 'editor_ready' as const,
          label: '草稿检查',
          status: 'fail' as const,
          detail: '输入框存在草稿',
          actionHint: '请清空或发送桌面端草稿'
        }
      ],
      safetyState: 'ok' as const,
      barState: 'tripped_or_not_ready' as const,
      summary: '输入框存在草稿'
    }
    expect(resolveGeminiDesktopRemediation({ report: failReport })?.label).toBe('前往处理草稿')
    const onOpenOfficial = vi.fn()
    render(
      <CocoGeminiDesktopHealthCard
        report={failReport}
        onRecheck={vi.fn()}
        onOpenOfficialApp={onOpenOfficial}
      />
    )
    expect(screen.queryByTestId('gemini-health-details-grid')).toBeNull()
    fireEvent.click(screen.getByTestId('gemini-health-primary-action'))
    expect(onOpenOfficial).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('gemini-health-details-toggle'))
    expect(screen.getByTestId('gemini-health-details-grid')).not.toBeNull()
  })
})
