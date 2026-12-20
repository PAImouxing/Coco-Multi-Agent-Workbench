// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CustomApiChatStreamEvent,
  CustomApiTokenSummary
} from '../../../../shared/api-tokens/custom-api-tokens'
import { useAppStore } from '@/store/index'
import {
  buildApiCocoAgentEntry,
  buildApiAgentId,
  buildTokenEndpointFingerprint,
  useCocoApiTokensStore
} from './coco-api-tokens-client'
import { useSessionDrafts } from './coco-composer-session'
import { useCocoCodexShellStore, type CocoChatMessage } from './coco-codex-shell-store'
import { validateSelectedModelForSend } from './coco-send-model-guard'
import {
  dispatchApiDirectSessionPrompt,
  resolveApiModelReasoningEfforts
} from './coco-api-direct-dispatch'
import {
  buildApiDirectChatHistory,
  handleCustomApiChatStreamEvent,
  sendApiDirectPrompt,
  stopApiDirectChat,
  useCocoApiDirectChatStore
} from './use-coco-api-direct-chat'
import { resolveApiSessionReadonlyReason } from './CocoEmptyAgentStage'
import { useCocoChatSend } from './use-coco-chat-send'
import { useCocoChatSession } from './use-coco-chat-session'
import { useCocoShellExecution } from './use-coco-shell-execution'

const mockStartChatStream = vi.fn()
const mockCancelChatStream = vi.fn()
const mockDeleteToken = vi.fn()
const mockListTokens = vi.fn()
const mockMigrateLegacy = vi.fn()
const mockListVaultSessions = vi.fn()
let streamListener: ((event: CustomApiChatStreamEvent) => void) | null = null

const TOKEN_OPENAI: CustomApiTokenSummary = {
  id: 'tok-alpha',
  name: '中转站 Alpha',
  provider: 'openai-compatible',
  baseUrl: 'https://relay.example.test/v1',
  models: ['gpt-4.1-mini', 'claude-sonnet-4-5'],
  defaultModel: 'gpt-4.1-mini',
  enabled: true,
  maskedApiKey: 'mock-***-001',
  updatedAt: 1700000000000
}

const TOKEN_OPENAI_FP = buildTokenEndpointFingerprint(TOKEN_OPENAI)

function resetStores(): void {
  window.localStorage.clear()
  useSessionDrafts.setState({}, true)
  useCocoApiDirectChatStore.getState().resetForTests()
  useCocoApiTokensStore.getState().resetForTests()
  useCocoCodexShellStore.setState({
    activeSection: 'chat',
    activeDrawer: null,
    activeAgentId: '',
    activeSessionId: null,
    addedBuiltinAgentIds: [],
    addedApiTokenIds: [],
    customAgents: [],
    recentSessions: [],
    vaultSessions: [],
    messagesBySession: {},
    selectedModelByAgent: {},
    onboardingAgentDetectDone: true,
    onboardingDetectModalOpen: false,
    pendingLegacyDetectedSync: false
  })
}

function installMockWindowApi(): void {
  streamListener = null
  mockStartChatStream.mockReset()
  mockCancelChatStream.mockReset()
  mockDeleteToken.mockReset()
  mockListTokens.mockReset()
  mockMigrateLegacy.mockReset()
  mockListVaultSessions.mockReset()

  mockStartChatStream.mockResolvedValue({ accepted: true })
  mockCancelChatStream.mockResolvedValue({ cancelled: true })
  mockDeleteToken.mockResolvedValue({ ok: true })
  mockListTokens.mockResolvedValue([TOKEN_OPENAI])
  mockMigrateLegacy.mockResolvedValue({
    summaries: [TOKEN_OPENAI],
    migratedIds: [],
    migratedIndexes: [],
    skipped: []
  })
  mockListVaultSessions.mockResolvedValue({ sessions: [] })

  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      customApiTokens: {
        list: mockListTokens,
        save: vi.fn(),
        delete: mockDeleteToken,
        migrateLegacy: mockMigrateLegacy,
        probeModels: vi.fn(),
        startChatStream: mockStartChatStream,
        cancelChatStream: mockCancelChatStream,
        onChatStreamEvent: (cb: (event: CustomApiChatStreamEvent) => void) => {
          streamListener = cb
          return () => {
            if (streamListener === cb) {
              streamListener = null
            }
          }
        }
      },
      aiVault: {
        listSessions: mockListVaultSessions
      }
    }
  })
}

function seedApiSession(sessionId: string, agentId: string, modelId = 'gpt-4.1-mini'): void {
  useCocoCodexShellStore.setState((s) => ({
    recentSessions: [
      ...s.recentSessions.filter((item) => item.id !== sessionId),
      { id: sessionId, title: sessionId, agentId, modelId, updatedAt: Date.now() }
    ]
  }))
}

describe('Coco API 直连流式对话与生命周期保护', () => {
  beforeEach(() => {
    resetStores()
    installMockWindowApi()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    resetStores()
  })

  it('buildApiDirectChatHistory 过滤空消息且防止最后一条相同 user 消息重复拼接', () => {
    const history: CocoChatMessage[] = [
      {
        id: 'm1',
        role: 'user',
        content: '第一问',
        agentId: 'api:tok-alpha',
        model: 'gpt-4.1-mini',
        createdAt: 1
      },
      {
        id: 'm2',
        role: 'assistant',
        content: '   ',
        error: '网络超时',
        agentId: 'api:tok-alpha',
        model: 'gpt-4.1-mini',
        createdAt: 2
      },
      {
        id: 'm3',
        role: 'assistant',
        content: '第一答',
        agentId: 'api:tok-alpha',
        model: 'gpt-4.1-mini',
        createdAt: 3
      },
      {
        id: 'm4',
        role: 'user',
        content: '第二问',
        agentId: 'api:tok-alpha',
        model: 'gpt-4.1-mini',
        createdAt: 4
      }
    ]

    expect(buildApiDirectChatHistory(history, '第二问')).toEqual([
      { role: 'user', content: '第一问' },
      { role: 'assistant', content: '第一答' },
      { role: 'user', content: '第二问' }
    ])

    expect(buildApiDirectChatHistory(history, '第三问')).toEqual([
      { role: 'user', content: '第一问' },
      { role: 'assistant', content: '第一答' },
      { role: 'user', content: '第二问' },
      { role: 'user', content: '第三问' }
    ])
  })

  it('SSE reasoning/delta 仅驻留内存流，直到 done 才一次性落盘 messagesBySession', async () => {
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    const sessionId = 'sess-stream-1'
    seedApiSession(sessionId, agentId)

    const started = await sendApiDirectPrompt({
      sessionId,
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '解释什么是 DPAPI',
      historyMessages: []
    })
    expect(started).toBe(true)
    expect(mockStartChatStream).toHaveBeenCalledTimes(1)
    const requestId: string = mockStartChatStream.mock.calls[0][0].requestId

    // 同会话生成中禁止重复发起并发请求
    const duplicate = await sendApiDirectPrompt({
      sessionId,
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '抢发消息',
      historyMessages: []
    })
    expect(duplicate).toBe(false)

    streamListener?.({ requestId, type: 'reasoning', text: '先理清 Windows 加密接口' })
    streamListener?.({ requestId, type: 'delta', text: 'DPAPI 是 ' })
    streamListener?.({ requestId, type: 'delta', text: 'Windows 数据保护接口。' })

    const activeStream = useCocoApiDirectChatStore.getState().streamsBySession[sessionId]
    expect(activeStream?.reasoning).toBe('先理清 Windows 加密接口')
    expect(activeStream?.text).toBe('DPAPI 是 Windows 数据保护接口。')
    // 流式阶段绝不频繁写入持久化消息数组
    expect(useCocoCodexShellStore.getState().messagesBySession[sessionId] ?? []).toHaveLength(0)

    streamListener?.({ requestId, type: 'done' })

    expect(useCocoApiDirectChatStore.getState().streamsBySession[sessionId]).toBeUndefined()
    const saved = useCocoCodexShellStore.getState().messagesBySession[sessionId] ?? []
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      role: 'assistant',
      agentId,
      model: 'gpt-4.1-mini',
      reasoning: '先理清 Windows 加密接口',
      content: 'DPAPI 是 Windows 数据保护接口。'
    })
  })

  it('stopApiDirectChat 立即取消上游、保留已生成片段落盘，并丢弃后续迟到 chunk', async () => {
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    const sessionId = 'sess-stop-1'
    seedApiSession(sessionId, agentId)

    await sendApiDirectPrompt({
      sessionId,
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '写一段长说明',
      historyMessages: []
    })
    const requestId: string = mockStartChatStream.mock.calls[0][0].requestId

    streamListener?.({ requestId, type: 'delta', text: '前半段已生成内容' })
    const stopped = stopApiDirectChat(sessionId)
    expect(stopped).toBe(true)
    expect(mockCancelChatStream).toHaveBeenCalledWith(requestId)
    expect(useCocoApiDirectChatStore.getState().streamsBySession[sessionId]).toBeUndefined()

    // 迟到的 delta / done / error 事件全部被 settledRequestSet 拦截
    handleCustomApiChatStreamEvent({ requestId, type: 'delta', text: '不应出现的尾包' })
    handleCustomApiChatStreamEvent({ requestId, type: 'done' })
    handleCustomApiChatStreamEvent({ requestId, type: 'error', error: '迟到报错' })

    const saved = useCocoCodexShellStore.getState().messagesBySession[sessionId] ?? []
    expect(saved).toHaveLength(1)
    expect(saved[0].content).toBe('前半段已生成内容')
    expect(saved[0].error).toBeUndefined()
  })

  it('上游中途触发 error 事件时，保留已输出内容并写入 error 字段', async () => {
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    const sessionId = 'sess-err-1'
    seedApiSession(sessionId, agentId)

    await sendApiDirectPrompt({
      sessionId,
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '触发中途报错',
      historyMessages: []
    })
    const requestId: string = mockStartChatStream.mock.calls[0][0].requestId

    streamListener?.({ requestId, type: 'delta', text: '部分回复' })
    streamListener?.({ requestId, type: 'error', error: '上游 HTTP 429 频率受限' })

    const saved = useCocoCodexShellStore.getState().messagesBySession[sessionId] ?? []
    expect(saved).toHaveLength(1)
    expect(saved[0].content).toBe('部分回复')
    expect(saved[0].error).toContain('429')
  })

  it('A/B 双会话并发流式生成互不串流，各自按 sessionId 独立落盘', async () => {
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    seedApiSession('sess-A', agentId, 'gpt-4.1-mini')
    seedApiSession('sess-B', agentId, 'claude-sonnet-4-5')

    await sendApiDirectPrompt({
      sessionId: 'sess-A',
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: 'A 的问题',
      historyMessages: []
    })
    await sendApiDirectPrompt({
      sessionId: 'sess-B',
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'claude-sonnet-4-5',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: 'B 的问题',
      historyMessages: []
    })

    const reqA: string = mockStartChatStream.mock.calls[0][0].requestId
    const reqB: string = mockStartChatStream.mock.calls[1][0].requestId
    expect(reqA).not.toBe(reqB)

    streamListener?.({ requestId: reqB, type: 'delta', text: '来自 B 的输出' })
    streamListener?.({ requestId: reqA, type: 'delta', text: '来自 A 的输出' })
    streamListener?.({ requestId: reqA, type: 'done' })
    streamListener?.({ requestId: reqB, type: 'done' })

    const msgsA = useCocoCodexShellStore.getState().messagesBySession['sess-A'] ?? []
    const msgsB = useCocoCodexShellStore.getState().messagesBySession['sess-B'] ?? []
    expect(msgsA).toHaveLength(1)
    expect(msgsA[0].content).toBe('来自 A 的输出')
    expect(msgsA[0].model).toBe('gpt-4.1-mini')
    expect(msgsB).toHaveLength(1)
    expect(msgsB[0].content).toBe('来自 B 的输出')
    expect(msgsB[0].model).toBe('claude-sonnet-4-5')
  })

  it('零项目 / 零 CLI 干净环境下发送 API 消息不弹添加项目弹窗，并直连主进程流式通道', async () => {
    const apiAgent = buildApiCocoAgentEntry(TOKEN_OPENAI)
    const mockOpenModal = vi.fn()
    useAppStore.setState({
      repos: [],
      activeWorktreeId: null,
      openModal: mockOpenModal
    })
    useCocoApiTokensStore.setState({
      tokens: [TOKEN_OPENAI],
      loaded: true,
      loading: false,
      error: null
    })
    useCocoCodexShellStore.setState({
      activeAgentId: apiAgent.id,
      addedApiTokenIds: [TOKEN_OPENAI.id],
      selectedModelByAgent: { [apiAgent.id]: 'gpt-4.1-mini' }
    })

    const draftKey = JSON.stringify([undefined, null, apiAgent.id])
    useSessionDrafts.setState({ [draftKey]: { text: '你好，零项目直聊', files: [] } })

    const { result } = renderHook(() => {
      const execution = useCocoShellExecution({
        activeSession: null,
        currentAgent: apiAgent,
        matchedRawVault: null
      })
      const send = useCocoChatSend(
        {
          projectName: '选择项目',
          branchName: 'main',
          worktreeId: undefined,
          embeddedBridge: null,
          onOpenTerminal: vi.fn(),
          onOpenDiff: vi.fn(),
          onOpenPreview: vi.fn(),
          onUserMessageSent: vi.fn(),
          workDir: '',
          onExecuteAgentPrompt: execution.handleExecuteAgentPrompt
        },
        apiAgent,
        draftKey
      )
      return { send }
    })

    await act(async () => {
      await result.current.send()
    })

    expect(mockOpenModal).not.toHaveBeenCalled()
    expect(mockStartChatStream).toHaveBeenCalledTimes(1)
    expect(mockStartChatStream.mock.calls[0][0]).toMatchObject({
      tokenId: TOKEN_OPENAI.id,
      model: 'gpt-4.1-mini',
      messages: [{ role: 'user', content: '你好，零项目直聊' }]
    })

    const createdSession = useCocoCodexShellStore.getState().recentSessions[0]
    expect(createdSession?.agentId).toBe(apiAgent.id)
    expect(createdSession?.modelId).toBe('gpt-4.1-mini')
  })

  it('重启异步加载 apiTokens 期间绝不把持久化 activeAgentId 覆盖回内置代理', async () => {
    const apiAgentId = buildApiAgentId(TOKEN_OPENAI.id)
    let resolveList: ((v: CustomApiTokenSummary[]) => void) | null = null
    mockListTokens.mockImplementation(
      () =>
        new Promise<CustomApiTokenSummary[]>((resolve) => {
          resolveList = resolve
        })
    )

    const baseSettings = useAppStore.getState().settings
    useAppStore.setState({
      settings: baseSettings
        ? { ...baseSettings, defaultTuiAgent: 'codex', disabledTuiAgents: [] }
        : null,
      ensureNativeDetectedAgents: vi.fn().mockResolvedValue(undefined),
      fetchRateLimits: vi.fn().mockResolvedValue(undefined)
    })
    useCocoCodexShellStore.setState({
      activeAgentId: apiAgentId,
      addedBuiltinAgentIds: ['codex'],
      addedApiTokenIds: [TOKEN_OPENAI.id],
      onboardingAgentDetectDone: true
    })

    const { result } = renderHook(() => useCocoChatSession())

    // 异步列表返回前，activeAgentId 必须保持 api:tok-alpha，绝不回退为 codex
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe(apiAgentId)
    expect(result.current.currentAgent).toBeNull()

    await act(async () => {
      resolveList?.([TOKEN_OPENAI])
      await Promise.resolve()
    })

    expect(useCocoCodexShellStore.getState().activeAgentId).toBe(apiAgentId)
    expect(result.current.currentAgent?.id).toBe(apiAgentId)
    expect(result.current.currentAgent?.name).toBe(TOKEN_OPENAI.name)
  })

  it('侧栏移除 API 代理绝不删除 DPAPI 令牌；令牌禁用后立即拦截发送', () => {
    useCocoApiTokensStore.setState({
      tokens: [TOKEN_OPENAI],
      loaded: true,
      loading: false,
      error: null
    })
    useCocoCodexShellStore.setState({
      activeAgentId: buildApiAgentId(TOKEN_OPENAI.id),
      addedApiTokenIds: [TOKEN_OPENAI.id]
    })

    useCocoCodexShellStore.getState().removeAgent(buildApiAgentId(TOKEN_OPENAI.id))
    expect(useCocoCodexShellStore.getState().addedApiTokenIds).toEqual([])
    expect(mockDeleteToken).not.toHaveBeenCalled()

    const disabledToken: CustomApiTokenSummary = { ...TOKEN_OPENAI, enabled: false }
    const guard = validateSelectedModelForSend({
      agentName: disabledToken.name,
      dispatchMode: 'api-direct',
      selectedModelId: 'gpt-4.1-mini',
      apiToken: disabledToken,
      hasActiveBridge: false
    })
    expect(guard.ok).toBe(false)
    if (!guard.ok) {
      expect(guard.reason).toContain('禁用')
    }
  })

  it('删除正在生成的会话时强制丢弃流，迟到结果绝不写回孤立 messagesBySession', async () => {
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    const sessionId = 'sess-deleting'
    seedApiSession(sessionId, agentId)

    await sendApiDirectPrompt({
      sessionId,
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '删除中测试',
      historyMessages: []
    })
    const requestId: string = mockStartChatStream.mock.calls[0][0].requestId
    streamListener?.({ requestId, type: 'delta', text: '不该被落盘的半截内容' })

    useCocoCodexShellStore.getState().deleteSession(sessionId)
    expect(mockCancelChatStream).toHaveBeenCalledWith(requestId)
    expect(useCocoApiDirectChatStore.getState().streamsBySession[sessionId]).toBeUndefined()

    handleCustomApiChatStreamEvent({ requestId, type: 'done' })
    useCocoCodexShellStore.getState().appendAssistantMessage(sessionId, {
      content: '孤立残留',
      agentId,
      model: 'gpt-4.1-mini'
    })
    expect(useCocoCodexShellStore.getState().messagesBySession[sessionId]).toBeUndefined()
  })

  it('令牌更换接口协议或域名后，旧会话按 apiEndpointFingerprint 拦截发送防跨服务泄密', () => {
    const originalFingerprint = buildTokenEndpointFingerprint(TOKEN_OPENAI)
    const switchedToken: CustomApiTokenSummary = {
      ...TOKEN_OPENAI,
      baseUrl: 'https://another-relay.example.test/v1'
    }
    const guard = validateSelectedModelForSend({
      agentName: switchedToken.name,
      dispatchMode: 'api-direct',
      selectedModelId: 'gpt-4.1-mini',
      apiToken: switchedToken,
      sessionEndpointFingerprint: originalFingerprint,
      hasActiveBridge: false
    })
    expect(guard.ok).toBe(false)
    if (!guard.ok) {
      expect(guard.reason).toContain('接口协议或服务地址已变更')
    }
  })

  it('apiTokens 加载失败保持 loaded=false 不覆盖持久化 API 代理，加载中收到较新广播不被旧列表覆盖', async () => {
    const apiAgentId = buildApiAgentId(TOKEN_OPENAI.id)
    mockListTokens.mockRejectedValueOnce(new Error('加密库暂时不可读'))
    useCocoCodexShellStore.setState({
      activeAgentId: apiAgentId,
      addedBuiltinAgentIds: ['codex'],
      addedApiTokenIds: [TOKEN_OPENAI.id],
      onboardingAgentDetectDone: true
    })
    const { unmount } = renderHook(() => useCocoChatSession())
    await act(async () => {
      await Promise.resolve()
    })
    expect(useCocoApiTokensStore.getState().loaded).toBe(false)
    expect(useCocoApiTokensStore.getState().loadStatus).toBe('error')
    expect(useCocoCodexShellStore.getState().activeAgentId).toBe(apiAgentId)
    unmount()

    useCocoApiTokensStore.getState().resetForTests()
    const listBox: { resolve: ((v: CustomApiTokenSummary[]) => void) | null } = { resolve: null }
    mockListTokens.mockImplementationOnce(
      () =>
        new Promise<CustomApiTokenSummary[]>((resolve) => {
          listBox.resolve = resolve
        })
    )
    const loadingPromise = useCocoApiTokensStore.getState().ensureLoaded()
    const newerToken: CustomApiTokenSummary = { ...TOKEN_OPENAI, name: '广播最新名称' }
    useCocoApiTokensStore.getState().setTokens([newerToken])
    listBox.resolve?.([TOKEN_OPENAI])
    await loadingPromise
    expect(useCocoApiTokensStore.getState().tokens[0]?.name).toBe('广播最新名称')
  })

  it('已有历史但缺少接口指纹的旧会话禁止自动认领当前服务，且最新目录为空时拦截已下架显式模型', () => {
    const apiAgent = buildApiCocoAgentEntry(TOKEN_OPENAI)
    useCocoApiTokensStore.setState({
      tokens: [TOKEN_OPENAI],
      loaded: true,
      loadStatus: 'loaded',
      loading: false,
      error: null
    })
    useCocoCodexShellStore.setState({
      activeAgentId: apiAgent.id,
      activeSessionId: 'legacy-no-fp',
      addedApiTokenIds: [TOKEN_OPENAI.id],
      recentSessions: [
        {
          id: 'legacy-no-fp',
          title: '旧历史会话',
          agentId: apiAgent.id,
          modelId: 'gpt-4.1-mini',
          updatedAt: 1
        }
      ],
      messagesBySession: {
        'legacy-no-fp': [
          {
            id: 'old-m1',
            role: 'user',
            content: '旧服务里的敏感历史',
            agentId: apiAgent.id,
            model: 'gpt-4.1-mini',
            createdAt: 1
          }
        ]
      }
    })

    const guard = validateSelectedModelForSend({
      agentName: TOKEN_OPENAI.name,
      dispatchMode: 'api-direct',
      selectedModelId: 'gpt-4.1-mini',
      apiToken: TOKEN_OPENAI,
      sessionEndpointFingerprint: undefined,
      sessionHasHistory: true,
      hasActiveBridge: false
    })
    expect(guard.ok).toBe(false)
    if (!guard.ok) {
      expect(guard.reason).toContain('缺少接口归属记录')
    }

    // recordUserMessage 也不允许自动绑定并写入消息
    const recorded = useCocoCodexShellStore.getState().recordUserMessage('尝试续聊')
    expect(recorded).toBeNull()
    expect(
      useCocoCodexShellStore.getState().recentSessions[0]?.apiEndpointFingerprint
    ).toBeUndefined()

    const readonly = resolveApiSessionReadonlyReason({
      currentAgent: apiAgent,
      activeSession: useCocoCodexShellStore.getState().recentSessions[0] ?? null,
      messageCount: 1,
      apiTokens: [TOKEN_OPENAI]
    })
    expect(readonly?.reason).toBe('missing-fingerprint')

    // 最新模型目录为空时，显式选中的历史模型绝不跳过校验
    const emptyCatalogGuard = validateSelectedModelForSend({
      agentName: TOKEN_OPENAI.name,
      dispatchMode: 'api-direct',
      selectedModelId: 'deprecated-model',
      apiToken: { ...TOKEN_OPENAI, models: [], defaultModel: '' },
      sessionEndpointFingerprint: TOKEN_OPENAI_FP,
      sessionHasHistory: true,
      hasActiveBridge: false
    })
    expect(emptyCatalogGuard.ok).toBe(false)
    if (!emptyCatalogGuard.ok) {
      expect(emptyCatalogGuard.reason).toContain('可用模型目录为空')
    }
  })

  it('混合旧库迁移仅清除已成功项并保留不合规待恢复项；空 done 事件落盘明确错误不静默吞掉', async () => {
    const legacyEntries = [
      {
        id: 'ok-1',
        name: '合规项',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: 'mock-ok-1234'
      },
      {
        id: 'bad-http',
        name: '不合规项',
        provider: 'openai-compatible',
        baseUrl: 'http://relay.example.test/v1',
        apiKey: 'mock-bad-5678'
      }
    ]
    window.localStorage.setItem('coco:custom-api-tokens:v1', JSON.stringify(legacyEntries))
    mockMigrateLegacy.mockResolvedValueOnce({
      summaries: [TOKEN_OPENAI],
      migratedIds: ['ok-1'],
      migratedIndexes: [0],
      skipped: [
        {
          index: 1,
          id: 'bad-http',
          name: '不合规项',
          provider: 'openai-compatible',
          baseUrl: 'http://relay.example.test/v1',
          reason: '远程 API 接口必须使用 https://'
        }
      ]
    })

    await useCocoApiTokensStore.getState().ensureLoaded()
    expect(mockMigrateLegacy).toHaveBeenCalledTimes(1)
    const remaining = JSON.parse(window.localStorage.getItem('coco:custom-api-tokens:v1') ?? '[]')
    expect(remaining).toHaveLength(1)
    expect(remaining[0].id).toBe('bad-http')
    expect(useCocoApiTokensStore.getState().legacyMigrationSkipped).toHaveLength(1)

    // 收到无内容的 done 事件必须写入错误，不能静默消失
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    seedApiSession('sess-empty-done', agentId)
    await sendApiDirectPrompt({
      sessionId: 'sess-empty-done',
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'gpt-4.1-mini',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '空完成测试',
      historyMessages: []
    })
    const reqId: string = mockStartChatStream.mock.calls.at(-1)?.[0].requestId
    streamListener?.({ requestId: reqId, type: 'done' })
    const msgs = useCocoCodexShellStore.getState().messagesBySession['sess-empty-done'] ?? []
    expect(msgs).toHaveLength(1)
    expect(msgs[0]?.error).toContain('未返回任何有效回复内容')
  })

  it('同域不同服务路径触发指纹失配拦截；前端迁移拒绝损坏授权字段并满足记录守恒', async () => {
    const tenantAToken: CustomApiTokenSummary = {
      ...TOKEN_OPENAI,
      baseUrl: 'https://gateway.example.test/tenant-a/v1'
    }
    const tenantBToken: CustomApiTokenSummary = {
      ...TOKEN_OPENAI,
      baseUrl: 'https://gateway.example.test/tenant-b/v1'
    }
    const fpA = buildTokenEndpointFingerprint(tenantAToken)
    const fpB = buildTokenEndpointFingerprint(tenantBToken)
    expect(fpA).not.toBe(fpB)

    const guard = validateSelectedModelForSend({
      agentName: tenantBToken.name,
      dispatchMode: 'api-direct',
      selectedModelId: 'gpt-4.1-mini',
      apiToken: tenantBToken,
      sessionEndpointFingerprint: fpA,
      sessionHasHistory: true,
      hasActiveBridge: false
    })
    expect(guard.ok).toBe(false)
    if (!guard.ok) {
      expect(guard.reason).toContain('接口协议或服务地址已变更')
    }

    // 混合 1 条合法 + 1 条损坏 baseUrl/enabled 字段类型：损坏记录不送入主进程、原样保留在 localStorage 且安全展示地址
    useCocoApiTokensStore.getState().resetForTests()
    window.localStorage.setItem(
      'coco:custom-api-tokens:v1',
      JSON.stringify([
        {
          id: 'valid-1',
          name: '合法项',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          apiKey: 'mock-valid-1234',
          enabled: true
        },
        {
          id: 'corrupt-1',
          name: '损坏授权项',
          provider: 'openai',
          baseUrl: 999,
          apiKey: 'mock-corrupt-5678',
          enabled: 'false'
        }
      ])
    )
    mockMigrateLegacy.mockResolvedValueOnce({
      summaries: [TOKEN_OPENAI],
      migratedIds: ['valid-1'],
      migratedIndexes: [0],
      skipped: []
    })

    await useCocoApiTokensStore.getState().ensureLoaded()
    expect(mockMigrateLegacy).toHaveBeenCalledTimes(1)
    expect(mockMigrateLegacy.mock.calls[0][0]).toHaveLength(1)
    const leftRaw: unknown[] = JSON.parse(
      window.localStorage.getItem('coco:custom-api-tokens:v1') ?? '[]'
    )
    // 守恒：2 条原记录 = 1 条安全迁入 + 1 条保留可恢复
    expect(leftRaw).toHaveLength(1)
    expect(useCocoApiTokensStore.getState().legacyMigrationSkipped).toHaveLength(1)
    expect(useCocoApiTokensStore.getState().legacyMigrationSkipped[0]?.reason).toContain(
      '地址字段类型损坏'
    )
  })

  it('首段有效文本立即同步上屏，后续同帧高频 delta 经 requestAnimationFrame 合批刷新且结束零丢字', async () => {
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    const sessionId = 'sess-raf-batch-1'
    seedApiSession(sessionId, agentId)

    const queuedFrames: FrameRequestCallback[] = []
    const rafSpy = vi
      .spyOn(globalThis, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        queuedFrames.push(cb)
        return queuedFrames.length
      })
    const cafSpy = vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {})

    try {
      const started = await sendApiDirectPrompt({
        sessionId,
        agentId,
        tokenId: TOKEN_OPENAI.id,
        modelId: 'gpt-4.1-mini',
        expectedEndpointFingerprint: TOKEN_OPENAI_FP,
        prompt: '测试首字直出与合批',
        historyMessages: []
      })
      expect(started).toBe(true)
      const requestId: string = mockStartChatStream.mock.calls[0][0].requestId

      // 首段纯空白不触发首字标记；首段有效非空白文本必须立刻同步进入 renderedStreamsBySession，无需等待 rAF
      streamListener?.({ requestId, type: 'delta', text: '   ' })
      expect(useCocoApiDirectChatStore.getState().renderedStreamsBySession[sessionId]?.text).toBe(
        ''
      )
      streamListener?.({ requestId, type: 'delta', text: '首段直出' })
      const afterFirst = useCocoApiDirectChatStore.getState().renderedStreamsBySession[sessionId]
      expect(afterFirst?.text).toBe('   首段直出')
      expect(afterFirst?.firstTextAt).toBeTypeOf('number')

      // 后续同帧连发 3 个 delta：权威态立即累计，但渲染快照只排期 1 次 rAF 合并提交
      const callsBeforeBatch = rafSpy.mock.calls.length
      streamListener?.({ requestId, type: 'delta', text: '-A' })
      streamListener?.({ requestId, type: 'delta', text: '-B' })
      streamListener?.({ requestId, type: 'delta', text: '-C' })
      expect(useCocoApiDirectChatStore.getState().streamsBySession[sessionId]?.text).toBe(
        '   首段直出-A-B-C'
      )
      expect(useCocoApiDirectChatStore.getState().renderedStreamsBySession[sessionId]?.text).toBe(
        '   首段直出'
      )
      expect(rafSpy.mock.calls.length).toBe(callsBeforeBatch + 1)

      // 触发该帧回调：一次性合并上屏
      const cb = queuedFrames.pop()
      cb?.(16)
      expect(useCocoApiDirectChatStore.getState().renderedStreamsBySession[sessionId]?.text).toBe(
        '   首段直出-A-B-C'
      )

      // 帧未触发前直接收到 done：权威缓冲区全部文本完整落盘，绝不丢尾包
      streamListener?.({ requestId, type: 'delta', text: '-尾包' })
      streamListener?.({ requestId, type: 'done' })
      expect(
        useCocoApiDirectChatStore.getState().renderedStreamsBySession[sessionId]
      ).toBeUndefined()
      const saved = useCocoCodexShellStore.getState().messagesBySession[sessionId] ?? []
      expect(saved).toHaveLength(1)
      expect(saved[0]?.content).toBe('   首段直出-A-B-C-尾包')
    } finally {
      rafSpy.mockRestore()
      cafSpy.mockRestore()
    }
  })

  it('resolveApiModelReasoningEfforts 准确识别多厂商推理模型并透传 reasoningEffort 到 startChatStream', async () => {
    expect(resolveApiModelReasoningEfforts('google', 'gemini-3-pro')).toEqual([
      'low',
      'medium',
      'high'
    ])
    expect(resolveApiModelReasoningEfforts('google', 'gemini-2.0-flash')).toEqual([])
    expect(resolveApiModelReasoningEfforts('anthropic', 'claude-sonnet-4-5')).toEqual([
      'low',
      'medium',
      'high',
      'xhigh'
    ])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5')).toEqual(['low', 'medium', 'high'])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5-mini')).toEqual([
      'low',
      'medium',
      'high'
    ])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5-nano')).toEqual([
      'low',
      'medium',
      'high'
    ])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5.1')).toEqual(['low', 'medium', 'high'])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5.2')).toEqual([
      'low',
      'medium',
      'high',
      'xhigh'
    ])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5.4')).toEqual([
      'low',
      'medium',
      'high',
      'xhigh'
    ])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-5.1-codex-max')).toEqual([
      'low',
      'medium',
      'high',
      'xhigh'
    ])
    expect(resolveApiModelReasoningEfforts('openai', 'o3-mini')).toEqual(['low', 'medium', 'high'])
    expect(resolveApiModelReasoningEfforts('openai', 'gpt-4.1-mini')).toEqual([])
    expect(resolveApiModelReasoningEfforts('openai-compatible', 'deepseek-r1')).toEqual([
      'low',
      'medium',
      'high'
    ])

    // 1. 直接调用 sendApiDirectPrompt 透传 reasoningEffort
    const agentId = buildApiAgentId(TOKEN_OPENAI.id)
    seedApiSession('sess-effort-direct', agentId, 'claude-sonnet-4-5')
    await sendApiDirectPrompt({
      sessionId: 'sess-effort-direct',
      agentId,
      tokenId: TOKEN_OPENAI.id,
      modelId: 'claude-sonnet-4-5',
      expectedEndpointFingerprint: TOKEN_OPENAI_FP,
      prompt: '深度分析架构',
      reasoningEffort: 'high',
      historyMessages: []
    })
    expect(mockStartChatStream.mock.calls.at(-1)?.[0]).toMatchObject({
      model: 'claude-sonnet-4-5',
      reasoningEffort: 'high'
    })

    // 2. 通过 dispatchApiDirectSessionPrompt 发送时，自动按当前模型支持的档位对齐（如 Google 仅到 high，xhigh 自动降为 high）
    const googleToken: CustomApiTokenSummary = {
      id: 'tok-google-effort',
      name: 'Google Gemini API',
      provider: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com',
      models: ['gemini-2.5-pro'],
      defaultModel: 'gemini-2.5-pro',
      enabled: true,
      maskedApiKey: 'mock-***-goo',
      updatedAt: Date.now()
    }
    const googleAgent = buildApiCocoAgentEntry(googleToken)
    useCocoApiTokensStore.setState({
      tokens: [googleToken],
      loaded: true,
      loadStatus: 'loaded',
      loading: false,
      error: null
    })
    const googleSessionId = 'sess-google-effort'
    useCocoCodexShellStore.setState({
      activeAgentId: googleAgent.id,
      activeSessionId: googleSessionId,
      addedApiTokenIds: [googleToken.id],
      thinkingLevel: 'xhigh',
      selectedModelByAgent: { [googleAgent.id]: 'gemini-2.5-pro' },
      recentSessions: [
        {
          id: googleSessionId,
          title: 'Google 推理档位对齐测试',
          agentId: googleAgent.id,
          modelId: 'gemini-2.5-pro',
          updatedAt: Date.now()
        }
      ],
      messagesBySession: {}
    })

    const activeSess = useCocoCodexShellStore.getState().recentSessions[0] ?? null
    dispatchApiDirectSessionPrompt(googleAgent, '请推理步骤', activeSess, () => {})
    await Promise.resolve()
    expect(mockStartChatStream.mock.calls.at(-1)?.[0]).toMatchObject({
      tokenId: googleToken.id,
      model: 'gemini-2.5-pro',
      reasoningEffort: 'high'
    })
  })
})
