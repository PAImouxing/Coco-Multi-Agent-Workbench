import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { listSupportedBuiltinCatalogAgents } from './coco-agent-catalog'
import { useCocoCodexShellStore } from './coco-codex-shell-store'
import { CocoAddAgentApiTab } from './CocoAddAgentApiTab'
import { CocoAddAgentBuiltinTab } from './CocoAddAgentBuiltinTab'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function CocoCustomAgentDialog(): React.JSX.Element | null {
  const open = useCocoCodexShellStore((s) => s.customAgentModalOpen)
  const initialTab = useCocoCodexShellStore((s) => s.customAgentModalInitialTab)
  const setOpen = useCocoCodexShellStore((s) => s.setCustomAgentModalOpen)
  const addedBuiltinAgentIds = useCocoCodexShellStore((s) => s.addedBuiltinAgentIds)
  const disabledTuiAgents = useAppStore((s) => s.settings?.disabledTuiAgents)

  const [tabOverride, setTabOverride] = useState<{
    openInitial: 'builtin' | 'api'
    tab: 'builtin' | 'api'
  } | null>(null)
  const activeTab =
    tabOverride && tabOverride.openInitial === initialTab ? tabOverride.tab : initialTab
  const wasOpenRef = useRef(false)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const addableCount = useMemo(() => {
    const supported = listSupportedBuiltinCatalogAgents()
    const addedSet = new Set(addedBuiltinAgentIds)
    const disabledSet = new Set<string>(disabledTuiAgents ?? [])
    return supported.filter((id) => !(addedSet.has(id) && !disabledSet.has(id))).length
  }, [addedBuiltinAgentIds, disabledTuiAgents])

  const handleClose = useCallback((): void => {
    setTabOverride(null)
    setOpen(false)
  }, [setOpen])

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      requestAnimationFrame(() => {
        const firstFocusable = modalRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
        ;(firstFocusable ?? modalRef.current)?.focus()
      })
    } else if (!open && wasOpenRef.current) {
      const target = previousFocusRef.current
      previousFocusRef.current = null
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus())
      }
    }
    wasOpenRef.current = open
  }, [open])

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        handleClose()
        return
      }
      if (event.key !== 'Tab' || !modalRef.current) {
        return
      }
      const focusables = Array.from(
        modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      )
      if (focusables.length === 0) {
        event.preventDefault()
        modalRef.current.focus()
        return
      }
      const first = focusables[0]
      const last = focusables.at(-1) ?? first
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !modalRef.current.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !modalRef.current.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, handleClose])

  if (!open) {
    return null
  }

  return (
    <div
      className="coco-v2-modal-backdrop coco-add-agent-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coco-add-agent-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose()
        }
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="coco-add-agent-modal"
        data-coco-add-agent-modal="true"
      >
        <div className="coco-onboard-head">
          <div className="coco-onboard-head-text">
            <h2 id="coco-add-agent-title" className="coco-onboard-title">
              添加代理
            </h2>
            <p className="coco-onboard-sub">
              可直接检测添加内置本机代理，或配置官方 / 中转站 API 令牌在主页直连对话。
            </p>
          </div>
          <button
            type="button"
            className="coco-v2-icon-btn"
            title="关闭 (Esc)"
            aria-label="关闭添加代理弹窗"
            onClick={handleClose}
          >
            <X size={15} />
          </button>
        </div>

        <div className="coco-add-agent-tabs" role="tablist" aria-label="代理接入类型">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'builtin'}
            className="coco-add-agent-tab"
            data-active={activeTab === 'builtin' ? 'true' : 'false'}
            onClick={() => setTabOverride({ openInitial: initialTab, tab: 'builtin' })}
          >
            <span>本机代理库</span>
            <span className="coco-add-agent-tab-count">{addableCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'api'}
            className="coco-add-agent-tab"
            data-active={activeTab === 'api' ? 'true' : 'false'}
            onClick={() => setTabOverride({ openInitial: initialTab, tab: 'api' })}
          >
            <span>API 令牌 / 中转站</span>
          </button>
        </div>

        {activeTab === 'builtin' ? (
          <CocoAddAgentBuiltinTab onClose={handleClose} />
        ) : (
          <CocoAddAgentApiTab onClose={handleClose} />
        )}
      </div>
    </div>
  )
}
