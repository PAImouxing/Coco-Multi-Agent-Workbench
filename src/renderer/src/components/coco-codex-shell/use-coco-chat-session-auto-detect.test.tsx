// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { useAppStore } from '@/store/index'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'
import { useCocoApiTokensStore } from './coco-api-tokens-client'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { useCocoChatSession } from './use-coco-chat-session'

type Deferred<T> = {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (err: unknown) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function SessionProbeHarness() {
  useCocoChatSession()
  return null
}

let nativeInventoryState: {
  state: 'pending' | 'successful' | 'failed'
  ids: TuiAgent[] | null
} = {
  state: 'pending',
  ids: null
}

function setNativeDetected(ids: TuiAgent[]): void {
  nativeInventoryState = { state: 'successful', ids }
  useAppStore.setState({
    detectedAgentIds: ids,
    localDetectedAgentIdsByContext: { native: ids },
    isDetectingLocalAgentsByContext: { native: false },
    isRefreshingLocalAgentsByContext: {}
  })
}

function resetHarnessState(
  overrides?: Partial<ReturnType<typeof useCocoCodexShellStore.getState>>
) {
  window.localStorage.clear()
  nativeInventoryState = { state: 'pending', ids: null }
  useCocoApiTokensStore.setState({ tokens: [], loaded: true })
  useCocoCodexShellStore.setState({
    addedBuiltinAgentIds: [],
    removedBuiltinAgentIds: [],
    discoveredBuiltinAgentIds: [],
    addedApiTokenIds: [],
    customAgents: [],
    recentSessions: [],
    vaultSessions: [],
    activeSessionId: null,
    activeAgentId: '',
    onboardingAgentDetectDone: false,
    onboardingDetectModalOpen: true,
    pendingLegacyDetectedSync: false,
    ...overrides
  })
  useAppStore.setState({
    detectedAgentIds: null,
    localDetectedAgentIdsByContext: {},
    isDetectingLocalAgentsByContext: { native: true },
    isRefreshingLocalAgentsByContext: {},
    ensureNativeDetectedAgents: vi.fn().mockResolvedValue(undefined),
    fetchRateLimits: vi.fn().mockResolvedValue(undefined),
    readLocalAgentInventory: vi.fn(() => nativeInventoryState)
  })
}

function installWindowApi(
  detectInstalled?: () => Promise<{ installed: boolean; platform: string }>
) {
  Object.defineProperty(window, 'api', {
    value: {
      aiVault: {
        listSessions: vi.fn().mockResolvedValue({ sessions: [] })
      },
      ...(detectInstalled
        ? {
            geminiDesktop: {
              detectInstalled
            }
          }
        : {})
    },
    configurable: true
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  resetHarnessState()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useCocoChatSession 首启并发检测竞态防护', () => {
  it('新装首次启动绝不静默挂入代理，保持勾选窗开启供用户手动确认（CLI 先回与桌面端先回行为一致）', async () => {
    // 顺序 1：CLI 先返回，Gemini 桌面端后返回
    const geminiDeferred1 = createDeferred<{ installed: boolean; platform: string }>()
    installWindowApi(() => geminiDeferred1.promise)

    render(<SessionProbeHarness />)

    act(() => {
      setNativeDetected(['codex'])
    })
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(false)
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([])

    await act(async () => {
      geminiDeferred1.resolve({ installed: true, platform: 'win32' })
      await geminiDeferred1.promise
    })

    const stateCliFirst = {
      added: [...useCocoCodexShellStore.getState().addedBuiltinAgentIds],
      discovered: [...useCocoCodexShellStore.getState().discoveredBuiltinAgentIds],
      done: useCocoCodexShellStore.getState().onboardingAgentDetectDone,
      modalOpen: useCocoCodexShellStore.getState().onboardingDetectModalOpen
    }
    expect(stateCliFirst).toEqual({
      added: [],
      discovered: [],
      done: false,
      modalOpen: true
    })

    cleanup()

    // 顺序 2：Gemini 桌面端先返回，CLI 后返回
    resetHarnessState()
    const geminiDeferred2 = createDeferred<{ installed: boolean; platform: string }>()
    installWindowApi(() => geminiDeferred2.promise)

    render(<SessionProbeHarness />)

    await act(async () => {
      geminiDeferred2.resolve({ installed: true, platform: 'win32' })
      await geminiDeferred2.promise
    })
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(false)

    act(() => {
      setNativeDetected(['codex'])
    })

    expect({
      added: [...useCocoCodexShellStore.getState().addedBuiltinAgentIds],
      discovered: [...useCocoCodexShellStore.getState().discoveredBuiltinAgentIds],
      done: useCocoCodexShellStore.getState().onboardingAgentDetectDone,
      modalOpen: useCocoCodexShellStore.getState().onboardingDetectModalOpen
    }).toEqual(stateCliFirst)
  })

  it('Gemini 桌面端探测超时或抛错时不永久阻塞老用户增量发现，也不擅自关闭新装勾选窗', async () => {
    const neverResolvingDetect = createDeferred<{ installed: boolean; platform: string }>()
    resetHarnessState({
      addedBuiltinAgentIds: ['codex'],
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false
    })
    installWindowApi(() => neverResolvingDetect.promise)

    render(<SessionProbeHarness />)
    act(() => {
      setNativeDetected(['codex', 'claude'])
    })
    // 超时前暂不抢跑
    expect(useCocoCodexShellStore.getState().discoveredBuiltinAgentIds).toEqual([])

    // 超过 4000ms 独立超时后自动兜底落定，老用户可看到新装的 claude
    await act(async () => {
      vi.advanceTimersByTime(4100)
      await Promise.resolve()
    })
    expect(useCocoCodexShellStore.getState().discoveredBuiltinAgentIds).toEqual(['claude'])
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(false)

    cleanup()
    resetHarnessState()
    installWindowApi(undefined)

    render(<SessionProbeHarness />)
    act(() => {
      setNativeDetected(['claude'])
    })
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([])
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(true)
  })

  it('两路均未检测到任何工具时，保持干净 Windows 空态与引导弹窗', async () => {
    const geminiDeferred = createDeferred<{ installed: boolean; platform: string }>()
    installWindowApi(() => geminiDeferred.promise)

    render(<SessionProbeHarness />)
    act(() => {
      setNativeDetected([])
    })
    await act(async () => {
      geminiDeferred.resolve({ installed: false, platform: 'win32' })
      await geminiDeferred.promise
    })

    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([])
    expect(useCocoCodexShellStore.getState().onboardingAgentDetectDone).toBe(false)
    expect(useCocoCodexShellStore.getState().onboardingDetectModalOpen).toBe(true)
  })

  it('检测过程中用户主动跳过或主动移除代理，迟到结果不得覆盖用户选择', async () => {
    const geminiDeferred = createDeferred<{ installed: boolean; platform: string }>()
    installWindowApi(() => geminiDeferred.promise)

    render(<SessionProbeHarness />)

    // 检测尚未结束，用户主动关闭首启弹窗跳过，并主动移除 gemini-desktop
    act(() => {
      useCocoCodexShellStore.getState().setOnboardingDetectModalOpen(false)
      useCocoCodexShellStore.getState().removeAgent(GEMINI_DESKTOP_AGENT_ID)
    })

    act(() => {
      setNativeDetected(['codex'])
    })
    await act(async () => {
      geminiDeferred.resolve({ installed: true, platform: 'win32' })
      await geminiDeferred.promise
    })

    // 既不能强行把 codex/gemini-desktop 塞入侧栏，也不能把主动移除的 gemini-desktop 放进发现卡
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([])
    expect(useCocoCodexShellStore.getState().discoveredBuiltinAgentIds).toEqual(['codex'])
    expect(useCocoCodexShellStore.getState().removedBuiltinAgentIds).toContain(
      GEMINI_DESKTOP_AGENT_ID
    )
  })

  it('老配置 pendingLegacyDetectedSync 同样等待两路检测落定后再同步，不因 CLI 先回而漏掉 Gemini 桌面端', async () => {
    resetHarnessState({
      addedBuiltinAgentIds: ['claude'],
      onboardingAgentDetectDone: true,
      onboardingDetectModalOpen: false,
      pendingLegacyDetectedSync: true
    })
    const geminiDeferred = createDeferred<{ installed: boolean; platform: string }>()
    installWindowApi(() => geminiDeferred.promise)

    render(<SessionProbeHarness />)
    act(() => {
      setNativeDetected(['codex'])
    })
    expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(true)

    await act(async () => {
      geminiDeferred.resolve({ installed: true, platform: 'win32' })
      await geminiDeferred.promise
    })

    expect(useCocoCodexShellStore.getState().pendingLegacyDetectedSync).toBe(false)
    expect(useCocoCodexShellStore.getState().addedBuiltinAgentIds).toEqual([
      'claude',
      'codex',
      GEMINI_DESKTOP_AGENT_ID
    ])
  })
})
