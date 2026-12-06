import { useEffect, useRef } from 'react'
import { createPointerRippleEngine } from './coco-pointer-ripple'
import { playCocoTactileSfx } from './coco-tactile-sfx'
import { getActiveCocoThemePreset, readCocoThemeFxSettings } from './coco-theme-presets'

const MOVE_MIN_DISTANCE_SQ = 26 * 26
const MOVE_MIN_INTERVAL_MS = 24

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  return Boolean(
    target.closest(
      'button, a, [role="button"], [role="tab"], [role="menuitem"], input[type="checkbox"]'
    )
  )
}

function isMotionPaused(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.cocoPaused === 'true') {
    return true
  }
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function CocoMicroInteractionLayer(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const engine = createPointerRippleEngine(canvas)
    let lastMoveX = -9999
    let lastMoveY = -9999
    let lastMoveMs = 0

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) {
        return
      }
      const fx = readCocoThemeFxSettings()
      const preset = getActiveCocoThemePreset()

      if (fx.uiSfxEnabled && isInteractiveTarget(event.target)) {
        playCocoTactileSfx(preset.id, 'click')
      }

      if (!fx.clickSparkEnabled || isMotionPaused()) {
        return
      }

      engine.emitClick(event.clientX, event.clientY, {
        primary: preset.styleProfile.sparkColor,
        secondary: preset.styleProfile.sparkSecondary
      })
    }

    const onPointerMove = (event: PointerEvent): void => {
      const now = performance.now()
      if (now - lastMoveMs < MOVE_MIN_INTERVAL_MS) {
        return
      }
      const dx = event.clientX - lastMoveX
      const dy = event.clientY - lastMoveY
      if (dx * dx + dy * dy < MOVE_MIN_DISTANCE_SQ) {
        return
      }

      const fx = readCocoThemeFxSettings()
      if (!fx.clickSparkEnabled || isMotionPaused()) {
        return
      }

      lastMoveX = event.clientX
      lastMoveY = event.clientY
      lastMoveMs = now

      const preset = getActiveCocoThemePreset()
      engine.emitMove(event.clientX, event.clientY, {
        primary: preset.styleProfile.sparkColor,
        secondary: preset.styleProfile.sparkSecondary
      })
    }

    window.addEventListener('resize', engine.resize, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => {
      window.removeEventListener('resize', engine.resize)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      engine.destroy()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-[110]"
      aria-hidden="true"
    />
  )
}
