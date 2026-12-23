import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GEMINI_DESKTOP_AGENT_ID } from './coco-agent-catalog'

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  refreshGeminiDesktopBridgeStatus: vi.fn(),
  runGeminiDesktopBridgeHealthCheck: vi.fn(),
  refreshGeminiDesktopControls: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess
  }
}))

vi.mock('./coco-gemini-desktop-bridge-client', () => ({
  refreshGeminiDesktopBridgeStatus: mocks.refreshGeminiDesktopBridgeStatus,
  runGeminiDesktopBridgeHealthCheck: mocks.runGeminiDesktopBridgeHealthCheck
}))

vi.mock('./coco-gemini-desktop-controls-client', () => ({
  refreshGeminiDesktopControls: mocks.refreshGeminiDesktopControls
}))

import {
  acceptDiscoveredSidebarAgents,
  notifyAddedBuiltinAgents
} from './coco-gemini-desktop-remediation'

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe('coco-gemini-desktop-remediation add notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.refreshGeminiDesktopBridgeStatus.mockResolvedValue({
      consent: { accepted: true },
      lastHealth: { processInstanceId: 'proc-1' }
    })
    mocks.runGeminiDesktopBridgeHealthCheck.mockResolvedValue({
      processInstanceId: 'proc-2'
    })
    mocks.refreshGeminiDesktopControls.mockResolvedValue(undefined)
  })

  it('calls toast.success with message only and hydrates when multiple added agents include gemini-desktop', async () => {
    const message = '已添加 2 个本机代理到侧边栏'
    notifyAddedBuiltinAgents({
      addedIds: ['codex', GEMINI_DESKTOP_AGENT_ID],
      message
    })

    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).toHaveBeenCalledWith(message)
    expect(mocks.toastSuccess.mock.calls[0]).toHaveLength(1)
    expect(JSON.stringify(mocks.toastSuccess.mock.calls[0])).not.toContain('进入 Gemini 桌面端')

    await flushMicrotasks()
    expect(mocks.refreshGeminiDesktopBridgeStatus).toHaveBeenCalledTimes(1)
    expect(mocks.runGeminiDesktopBridgeHealthCheck).toHaveBeenCalledWith({ clearCircuit: false })
    expect(mocks.refreshGeminiDesktopControls).toHaveBeenCalledWith('proc-2')
  })

  it('passes activateFirst: true for a single gemini-desktop agent and keeps the toast action-free', async () => {
    const addBuiltinAgents = vi.fn().mockReturnValue([GEMINI_DESKTOP_AGENT_ID])

    acceptDiscoveredSidebarAgents({
      agentIds: [GEMINI_DESKTOP_AGENT_ID],
      addBuiltinAgents
    })

    expect(addBuiltinAgents).toHaveBeenCalledTimes(1)
    expect(addBuiltinAgents).toHaveBeenCalledWith([GEMINI_DESKTOP_AGENT_ID], {
      activateFirst: true
    })
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已加入 1 个新发现的本机代理')
    expect(mocks.toastSuccess.mock.calls[0]).toHaveLength(1)

    await flushMicrotasks()
    expect(mocks.refreshGeminiDesktopBridgeStatus).toHaveBeenCalledTimes(1)
  })

  it('skips gemini-desktop hydration when adding non-Gemini agents and still shows a plain toast', async () => {
    const message = '已添加 2 个本机代理到侧边栏'
    notifyAddedBuiltinAgents({
      addedIds: ['codex', 'claude'],
      message
    })

    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
    expect(mocks.toastSuccess).toHaveBeenCalledWith(message)
    expect(mocks.toastSuccess.mock.calls[0]).toHaveLength(1)

    await flushMicrotasks()
    expect(mocks.refreshGeminiDesktopBridgeStatus).not.toHaveBeenCalled()
    expect(mocks.runGeminiDesktopBridgeHealthCheck).not.toHaveBeenCalled()
    expect(mocks.refreshGeminiDesktopControls).not.toHaveBeenCalled()
  })

  it('does not toast or hydrate when acceptDiscoveredSidebarAgents adds nothing', async () => {
    const addBuiltinAgents = vi.fn().mockReturnValue([])

    acceptDiscoveredSidebarAgents({
      agentIds: [GEMINI_DESKTOP_AGENT_ID],
      addBuiltinAgents
    })

    expect(addBuiltinAgents).toHaveBeenCalledWith([GEMINI_DESKTOP_AGENT_ID], {
      activateFirst: true
    })
    expect(mocks.toastSuccess).not.toHaveBeenCalled()

    await flushMicrotasks()
    expect(mocks.refreshGeminiDesktopBridgeStatus).not.toHaveBeenCalled()
  })
})
