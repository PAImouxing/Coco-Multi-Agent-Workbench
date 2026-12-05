import { useEffect, useState } from 'react'
import {
  getActiveCocoThemeMode,
  getActiveCocoThemePreset,
  readCocoThemeFxSettings,
  type CocoResumeFx
} from './coco-theme-presets'

export function CocoResumeFxOverlay(): React.JSX.Element | null {
  const [activeFx, setActiveFx] = useState<{ fx: CocoResumeFx; color: string; id: number } | null>(
    null
  )

  useEffect(() => {
    let hideTimer: number | null = null
    const onVisibility = (): void => {
      if (document.hidden) {
        return
      }
      const fx = readCocoThemeFxSettings().resumeFx
      if (fx === 'off') {
        return
      }
      const preset = getActiveCocoThemePreset()
      const palette = preset.previews[getActiveCocoThemeMode()]
      setActiveFx({ fx, color: palette.accent, id: Date.now() })
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer)
      }
      hideTimer = window.setTimeout(() => {
        setActiveFx(null)
      }, 480)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer)
      }
    }
  }, [])

  if (!activeFx) {
    return null
  }

  return (
    <div
      key={activeFx.id}
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      {activeFx.fx === 'scan' ? (
        <div
          className="coco-resume-scan absolute inset-x-0 top-0 h-20"
          style={{
            background: `linear-gradient(180deg, transparent 0%, ${activeFx.color}55 50%, transparent 100%)`
          }}
        />
      ) : null}
      {activeFx.fx === 'iris' ? (
        <div className="flex size-full items-center justify-center">
          <div
            className="coco-resume-iris size-64 rounded-full border-2"
            style={{ borderColor: activeFx.color }}
          />
        </div>
      ) : null}
      {activeFx.fx === 'glitch' ? (
        <div
          className="coco-resume-glitch absolute inset-0"
          style={{
            background: `repeating-linear-gradient(0deg, ${activeFx.color}22 0 3px, transparent 3px 12px)`
          }}
        />
      ) : null}
    </div>
  )
}
