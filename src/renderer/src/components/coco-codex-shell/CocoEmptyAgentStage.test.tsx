// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CocoNoAgentWelcome } from './CocoEmptyAgentStage'
import { COCO_LOGO_PATH } from './CocoWindowTitlebar'

describe('CocoNoAgentWelcome', () => {
  afterEach(() => {
    cleanup()
  })

  it('渲染 Coco 矢量 Logo 而非 Radar 图标，并使用配对的 primary/secondary 按钮', () => {
    const { container } = render(
      <CocoNoAgentWelcome onOpenDetectModal={vi.fn()} onOpenApiTokenSettings={vi.fn()} />
    )

    const logoWrap = container.querySelector('.coco-v2-empty-logo')
    expect(logoWrap).not.toBeNull()
    const pathEl = logoWrap?.querySelector('svg path')
    expect(pathEl?.getAttribute('d')).toBe(COCO_LOGO_PATH)

    expect(container.querySelector('.coco-v2-welcome-mark')).toBeNull()
    expect(container.querySelector('.lucide-radar')).toBeNull()

    const detectBtn = screen.getByRole('button', { name: '检测本机代理' })
    expect(detectBtn.classList.contains('coco-v2-btn-primary')).toBe(true)

    const tokenBtn = screen.getByRole('button', { name: '配置 API 令牌' })
    expect(tokenBtn.classList.contains('coco-v2-btn-secondary')).toBe(true)
    expect(tokenBtn.classList.contains('coco-v2-pill-btn')).toBe(false)
  })

  it('点击两颗按钮正确触发各自回调', () => {
    const onOpenDetectModal = vi.fn()
    const onOpenApiTokenSettings = vi.fn()
    render(
      <CocoNoAgentWelcome
        onOpenDetectModal={onOpenDetectModal}
        onOpenApiTokenSettings={onOpenApiTokenSettings}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: '检测本机代理' }))
    expect(onOpenDetectModal).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '配置 API 令牌' }))
    expect(onOpenApiTokenSettings).toHaveBeenCalledTimes(1)
  })
})
