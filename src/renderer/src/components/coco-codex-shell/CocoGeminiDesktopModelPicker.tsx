import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, RefreshCw } from 'lucide-react'
import type { GeminiDesktopControlsSnapshot } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'
import type { GeminiDesktopSelectModelParams } from '../../../../preload/api/agent-accounts/gemini-desktop-bridge'

export function CocoGeminiDesktopModelPicker(props: {
  controls: GeminiDesktopControlsSnapshot | null
  detectedModel?: string | null
  loadingControls?: boolean
  disabled?: boolean
  onRefreshControls?: () => void
  onSelectModel?: (params: GeminiDesktopSelectModelParams) => void
}): React.JSX.Element {
  const {
    controls,
    detectedModel,
    loadingControls = false,
    disabled = false,
    onRefreshControls,
    onSelectModel
  } = props
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; bottom: number }>({ left: 16, bottom: 72 })
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    const onDown = (event: MouseEvent): void => {
      if (
        event.target instanceof Node &&
        !popoverRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const activeModel =
    controls?.currentModel?.trim() ||
    detectedModel?.trim() ||
    (loadingControls ? '读取模型中…' : '未读取模型')
  const thinkingSuffix = controls?.thinkingLevel?.trim()
    ? ` · ${controls.thinkingLevel.trim()}`
    : ''
  const models = controls?.models ?? []
  const thinkingLevels = controls?.thinkingLevels ?? []
  const triggerDisabled = disabled || loadingControls

  const handleToggle = (target: HTMLElement): void => {
    if (open) {
      setOpen(false)
      return
    }
    const rect = target.getBoundingClientRect()
    setPos({
      left: Math.max(16, Math.min(rect.right - 240, window.innerWidth - 260)),
      bottom: window.innerHeight - rect.top + 8
    })
    setOpen(true)
    if (!controls && onRefreshControls) {
      onRefreshControls()
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="coco-v2-select-trigger"
        data-testid="gemini-desktop-model-trigger"
        data-open={open ? 'true' : 'false'}
        disabled={triggerDisabled}
        title={
          triggerDisabled
            ? '生成或同步网页端状态期间暂不可切换模型'
            : '切换官方 Gemini 网页端模型与思考深度（零抢焦）'
        }
        onClick={(e) => handleToggle(e.currentTarget)}
      >
        <span>
          {activeModel}
          {thinkingSuffix}
        </span>
        <ChevronDown size={12} />
      </button>
      {open ? (
        <div
          ref={popoverRef}
          className="coco-v2-popover coco-gemini-model-popover"
          data-testid="gemini-desktop-model-popover"
          style={{ left: pos.left, bottom: pos.bottom }}
        >
          <div className="coco-gemini-model-popover-head">
            <span>网页端模型</span>
            {onRefreshControls ? (
              <button
                type="button"
                className="coco-v2-icon-btn"
                aria-label="刷新网页端模型列表"
                disabled={loadingControls}
                onClick={onRefreshControls}
              >
                <RefreshCw size={12} />
              </button>
            ) : null}
          </div>
          {models.length > 0 ? (
            models.map((opt) => {
              const isSelected =
                opt.selected || opt.label.toLowerCase() === activeModel.toLowerCase()
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`coco-v2-popover-btn${isSelected ? ' coco-gemini-model-item-active' : ''}`}
                  disabled={loadingControls}
                  onClick={() => {
                    setOpen(false)
                    onSelectModel?.({
                      modelLabel: opt.label,
                      ...(opt.tier ? { modelTier: opt.tier } : {})
                    })
                  }}
                >
                  <span className="coco-gemini-model-opt-text">
                    <span>{opt.label}</span>
                    {opt.description ? (
                      <span className="coco-gemini-model-opt-desc">{opt.description}</span>
                    ) : null}
                  </span>
                  {isSelected ? <Check size={13} /> : null}
                </button>
              )
            })
          ) : (
            <div className="coco-gemini-model-empty" data-testid="gemini-desktop-model-empty">
              <span>{loadingControls ? '正在读取网页端模型…' : '未读取到网页端模型'}</span>
              {onRefreshControls ? (
                <button
                  type="button"
                  className="coco-v2-pill-btn"
                  data-testid="gemini-desktop-reload-models"
                  disabled={loadingControls}
                  onClick={onRefreshControls}
                >
                  {loadingControls ? '读取中…' : '重新读取模型'}
                </button>
              ) : null}
            </div>
          )}
          {thinkingLevels.length > 0 ? (
            <div className="coco-gemini-thinking-section">
              <div className="coco-gemini-thinking-label">Thinking level</div>
              <div className="coco-gemini-thinking-pills">
                {thinkingLevels.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    className={`coco-v2-pill-btn${lvl.selected ? ' coco-gemini-thinking-active' : ''}`}
                    disabled={loadingControls}
                    onClick={() => {
                      setOpen(false)
                      onSelectModel?.({ thinkingLevel: lvl.label })
                    }}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
