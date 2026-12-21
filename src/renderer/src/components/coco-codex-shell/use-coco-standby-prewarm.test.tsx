// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import { boostCocoStandbyPrewarm, useCocoStandbyPrewarm } from './use-coco-standby-prewarm'

describe('useCocoStandbyPrewarm', () => {
  const prewarmStandby = vi.fn(async () => ({ started: true }))
  const clearStandby = vi.fn(async () => {})
  let originalApi: typeof window.api

  beforeEach(() => {
    vi.useFakeTimers()
    prewarmStandby.mockClear()
    clearStandby.mockClear()
    originalApi = window.api
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double for renderer preload bridge
    window.api = {
      ...originalApi,
      pipelines: {
        ...originalApi?.pipelines,
        prewarmStandby,
        clearStandby
      }
    } as typeof window.api
    useAppStore.setState({
      detectedAgentIds: ['codex'],
      localDetectedAgentIdsByContext: {}
    })
  })

  afterEach(() => {
    window.api = originalApi
    vi.useRealTimers()
  })

  it('promotes scheduled prewarm immediately on composer focus/typing and deduplicates repeated boosts', () => {
    const { unmount } = renderHook(() =>
      useCocoStandbyPrewarm({
        enabled: true,
        agentId: 'codex',
        workDir: 'C:\\Work\\Demo',
        permissionMode: 'ask'
      })
    )

    expect(prewarmStandby).not.toHaveBeenCalled()

    act(() => {
      boostCocoStandbyPrewarm()
      boostCocoStandbyPrewarm()
    })

    expect(prewarmStandby).toHaveBeenCalledTimes(1)
    expect(prewarmStandby).toHaveBeenCalledWith({
      agent: 'codex',
      workDir: 'C:\\Work\\Demo',
      permissionMode: 'ask'
    })

    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(prewarmStandby).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('fires automatically on idle fallback timer without waiting 400ms', () => {
    const { unmount } = renderHook(() =>
      useCocoStandbyPrewarm({
        enabled: true,
        agentId: 'codex',
        workDir: 'C:\\Work\\Demo',
        permissionMode: 'auto'
      })
    )

    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(prewarmStandby).toHaveBeenCalledTimes(1)
    expect(prewarmStandby).toHaveBeenCalledWith({
      agent: 'codex',
      workDir: 'C:\\Work\\Demo',
      permissionMode: 'auto'
    })
    unmount()
  })

  it('clears standby when disabled with clearWhenDisabled=true', () => {
    const { unmount } = renderHook(() =>
      useCocoStandbyPrewarm({
        enabled: false,
        clearWhenDisabled: true,
        agentId: 'codex',
        workDir: 'C:\\Work\\Demo',
        permissionMode: 'ask'
      })
    )

    expect(clearStandby).toHaveBeenCalledWith('ineligible')
    expect(prewarmStandby).not.toHaveBeenCalled()
    unmount()
  })
})
