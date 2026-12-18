import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronRight, RefreshCw, Settings } from 'lucide-react'
import type { AgentSessionUnavailable } from '../../../../shared/agent-session/failures/agent-session-availability'
import {
  computeOrchestratorSubmenuPosition,
  partitionAntigravityOrchestratorChoices,
  type AntigravityOrchestratorMenuItem,
  type SubmenuPlacementResult
} from '@/components/native-chat/session/options/controls/antigravity-orchestrator-menu'
import { formatEmptyModelCatalogNote } from './coco-send-model-guard'
import { DEFAULT_MODEL_SENTINEL, type CocoAgentEntry } from './coco-codex-shell-store'

export function CocoOrchestratorModelRow(props: {
  parentRef: React.RefObject<HTMLDivElement | null>
  items: readonly AntigravityOrchestratorMenuItem[]
  currentModelId: string
  onSelectModel: (modelId: string) => void
  onOpenSettings?: () => void
}): React.JSX.Element {
  const { parentRef, items, currentModelId, onSelectModel, onOpenSettings } = props
  const [submenuOpen, setSubmenuOpen] = useState(false)
  const [submenuPos, setSubmenuPos] = useState<SubmenuPlacementResult | null>(null)
  const rowRef = useRef<HTMLButtonElement | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
    }
  }, [])

  const openSubmenu = (): void => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    const parentEl = parentRef.current
    const rowEl = rowRef.current
    if (parentEl && rowEl) {
      setSubmenuPos(
        computeOrchestratorSubmenuPosition({
          parentRect: parentEl.getBoundingClientRect(),
          rowRect: rowEl.getBoundingClientRect(),
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight
        })
      )
    }
    setSubmenuOpen(true)
  }

  const scheduleClose = (): void => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
    }
    closeTimerRef.current = window.setTimeout(() => {
      setSubmenuOpen(false)
      closeTimerRef.current = null
    }, 140)
  }

  const activeItem = items.find((item) => item.choice.value === currentModelId)
  const activeLabel = activeItem?.displayName ?? items[0]?.displayName ?? '默认规划模型'

  return (
    <>
      <button
        ref={rowRef}
        type="button"
        className="coco-v2-popover-btn"
        data-testid="coco-antigravity-orchestrator-row"
        aria-haspopup="menu"
        aria-expanded={submenuOpen}
        onMouseEnter={openSubmenu}
        onMouseLeave={scheduleClose}
        onClick={() => {
          if (submenuOpen) {
            setSubmenuOpen(false)
          } else {
            openSubmenu()
          }
        }}
      >
        <span className="coco-v2-item-main">
          <span className="coco-v2-item-title">编排器 · {activeLabel}</span>
          <span className="coco-orch-new-badge">新</span>
        </span>
        <span className="coco-v2-item-meta">
          {activeItem ? <Check size={13} /> : null}
          <ChevronRight size={13} />
        </span>
      </button>
      {submenuOpen && submenuPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="coco-orch-submenu"
              data-coco-orch-submenu="true"
              data-testid="coco-antigravity-orchestrator-submenu"
              data-placement={submenuPos.placement}
              style={{ left: submenuPos.left, top: submenuPos.top }}
              role="menu"
              onMouseEnter={openSubmenu}
              onMouseLeave={scheduleClose}
            >
              <div className="coco-orch-submenu-header">选择编排器规划模型</div>
              {items.map((item) => (
                <button
                  key={item.choice.value}
                  type="button"
                  className="coco-v2-popover-btn"
                  data-orchestrator-model-id={item.choice.value}
                  onClick={() => {
                    setSubmenuOpen(false)
                    onSelectModel(item.choice.value)
                  }}
                >
                  <span className="coco-v2-item-title">{item.displayName}</span>
                  {item.choice.value === currentModelId ? <Check size={14} /> : null}
                </button>
              ))}
              {onOpenSettings ? (
                <>
                  <div className="coco-v2-popover-divider" />
                  <button
                    type="button"
                    className="coco-v2-popover-btn"
                    data-testid="coco-antigravity-orchestrator-settings-trigger"
                    onClick={() => {
                      setSubmenuOpen(false)
                      onOpenSettings()
                    }}
                  >
                    <span className="coco-v2-item-main">
                      <Settings size={13} />
                      <span>执行器设置</span>
                    </span>
                  </button>
                </>
              ) : null}
            </div>,
            document.body
          )
        : null}
    </>
  )
}

export function CocoComposerModelMenu(props: {
  menuRef: React.RefObject<HTMLDivElement | null>
  style: React.CSSProperties
  currentAgent: CocoAgentEntry
  currentModelId: string
  modelOptions: readonly { id: string; label: string }[]
  loadingModels: boolean
  isApiMode?: boolean
  isStructuredAgent: boolean
  catalogUnavailable: AgentSessionUnavailable | null
  onRefreshModels?: () => void
  onOpenOrchestratorSettings?: () => void
  onSelectModel: (agentId: string, modelId: string) => void | Promise<void>
  onClose: () => void
}): React.JSX.Element {
  const {
    menuRef,
    style,
    currentAgent,
    currentModelId,
    modelOptions,
    loadingModels,
    isApiMode,
    isStructuredAgent,
    catalogUnavailable,
    onRefreshModels,
    onOpenOrchestratorSettings,
    onSelectModel,
    onClose
  } = props

  const { orchestratorItems, regularModelOptions } = useMemo(() => {
    if (catalogUnavailable) {
      return { orchestratorItems: [], regularModelOptions: [] }
    }
    if (currentAgent.id !== 'antigravity') {
      return { orchestratorItems: [], regularModelOptions: modelOptions }
    }
    const grouped = partitionAntigravityOrchestratorChoices(
      modelOptions.map((item) => ({ value: item.id, label: item.label })),
      (choice) => choice.label
    )
    return {
      orchestratorItems: grouped.orchestratorItems,
      regularModelOptions: grouped.regularChoices.map((c) => ({ id: c.value, label: c.label }))
    }
  }, [catalogUnavailable, currentAgent.id, modelOptions])
  const hasVisibleModels = !catalogUnavailable && modelOptions.length > 0
  // Why: keep trusted cached models immediately selectable during background refresh without reverting to "检测中…".
  const showDetectingLabel = loadingModels && !hasVisibleModels

  const isApiAgent = isApiMode ?? currentAgent.kind === 'api'
  const canRefreshCatalog = (isStructuredAgent || isApiAgent) && Boolean(onRefreshModels)

  return (
    <div ref={menuRef} className="coco-v2-popover" style={style} role="menu">
      <div
        className={
          canRefreshCatalog
            ? 'coco-v2-popover-title coco-v2-popover-title-row'
            : 'coco-v2-popover-title'
        }
      >
        <span>
          {currentAgent.name} 模型{showDetectingLabel ? '（检测中…）' : ''}
        </span>
        {canRefreshCatalog && onRefreshModels ? (
          <button
            type="button"
            className="coco-v2-popover-action-btn"
            title={isApiAgent ? '重新从 API 端点拉取模型列表' : '重新检测本机可用模型'}
            aria-label="刷新模型目录"
            disabled={loadingModels}
            onClick={onRefreshModels}
          >
            <RefreshCw size={11} className={loadingModels ? 'coco-v2-spin' : undefined} />
          </button>
        ) : null}
      </div>
      {!isApiAgent ? (
        <button
          type="button"
          className="coco-v2-popover-btn"
          onClick={() => {
            void onSelectModel(currentAgent.id, DEFAULT_MODEL_SENTINEL)
            onClose()
          }}
        >
          <span>跟随 CLI 默认</span>
          {currentModelId === DEFAULT_MODEL_SENTINEL ? <Check size={14} /> : null}
        </button>
      ) : null}
      {!isApiAgent && hasVisibleModels ? <div className="coco-v2-popover-divider" /> : null}
      {orchestratorItems.length > 0 ? (
        <>
          <CocoOrchestratorModelRow
            parentRef={menuRef}
            items={orchestratorItems}
            currentModelId={currentModelId}
            onSelectModel={(modelId) => {
              void onSelectModel(currentAgent.id, modelId)
              onClose()
            }}
            onOpenSettings={
              onOpenOrchestratorSettings
                ? () => {
                    onClose()
                    onOpenOrchestratorSettings()
                  }
                : undefined
            }
          />
          {regularModelOptions.length > 0 ? <div className="coco-v2-popover-divider" /> : null}
        </>
      ) : null}
      {regularModelOptions.length > 0 ? (
        <div className="coco-v2-popover-scroll">
          {regularModelOptions.map((model) => (
            <button
              key={model.id}
              type="button"
              className="coco-v2-popover-btn"
              onClick={() => {
                void onSelectModel(currentAgent.id, model.id)
                onClose()
              }}
            >
              <span className="coco-v2-item-title">{model.label}</span>
              {model.id === currentModelId ? <Check size={14} /> : null}
            </button>
          ))}
        </div>
      ) : null}
      {!loadingModels && (Boolean(catalogUnavailable) || !hasVisibleModels) ? (
        <div className="coco-v2-popover-note">
          {formatEmptyModelCatalogNote(isStructuredAgent, catalogUnavailable, isApiAgent)}
        </div>
      ) : null}
    </div>
  )
}
