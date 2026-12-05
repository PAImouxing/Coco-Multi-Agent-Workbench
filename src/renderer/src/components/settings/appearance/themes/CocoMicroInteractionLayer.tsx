import { useEffect, useState } from 'react'
import { playCocoTactileSfx } from './coco-tactile-sfx'
import { getActiveCocoThemePreset, readCocoThemeFxSettings } from './coco-theme-presets'

type SparkBurst = {
  id: number
  x: number
  y: number
  color: string
  secondary: string
}

const SPARK_ANGLES = [0, 72, 144, 216, 288] as const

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

export function CocoMicroInteractionLayer(): React.JSX.Element | null {
  const [bursts, setBursts] = useState<readonly SparkBurst[]>([])

  useEffect(() => {
    let nextId = 1
    const timers = new Set<number>()

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) {
        return
      }
      const fx = readCocoThemeFxSettings()
      const preset = getActiveCocoThemePreset()

      if (fx.uiSfxEnabled && isInteractiveTarget(event.target)) {
        playCocoTactileSfx(preset.id, 'click')
      }

      if (!fx.clickSparkEnabled) {
        return
      }

      const id = nextId
      nextId += 1
      const burst: SparkBurst = {
        id,
        x: event.clientX,
        y: event.clientY,
        color: preset.styleProfile.sparkColor,
        secondary: preset.styleProfile.sparkSecondary
      }
      setBursts((prev) => [...prev.slice(-5), burst])

      const timer = window.setTimeout(() => {
        timers.delete(timer)
        setBursts((prev) => prev.filter((item) => item.id !== id))
      }, 420)
      timers.add(timer)
    }

    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      for (const timer of timers) {
        window.clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  if (bursts.length === 0) {
    return null
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-[110] overflow-hidden" aria-hidden="true">
      {bursts.map((burst) => (
        <div
          key={burst.id}
          className="coco-click-spark"
          style={{ left: `${burst.x}px`, top: `${burst.y}px` }}
        >
          <span className="coco-click-spark-ring" style={{ borderColor: burst.color }} />
          {SPARK_ANGLES.map((angle, idx) => (
            <span
              key={angle}
              className="coco-click-spark-dot"
              style={{
                backgroundColor: idx % 2 === 0 ? burst.color : burst.secondary,
                transform: `rotate(${angle}deg) translateY(-16px)`
              }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
