import { useEffect, useState } from 'react'
import {
  getActiveCocoThemePreset,
  readCocoThemeFxSettings,
  type CocoResumeFx
} from './coco-theme-presets'

export function CocoResumeFxOverlay(): React.JSX.Element | null {
  const [activeFx, setActiveFx] = useState<{
    fx: Exclude<CocoResumeFx, 'off'>
    glow: string
  } | null>(null)

  useEffect(() => {
    let timer: number | null = null
    const handleVisibility = (): void => {
      if (document.hidden) {
        return
      }
      const settings = readCocoThemeFxSettings()
      if (settings.resumeFx === 'off') {
        return
      }
      const preset = getActiveCocoThemePreset()
      setActiveFx({ fx: settings.resumeFx, glow: preset.palette.scanGlow })
      if (timer !== null) {
        window.clearTimeout(timer)
      }
      timer = window.setTimeout(() => {
        setActiveFx(null)
      }, 450)
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      if (timer !== null) {
        window.clearTimeout(timer)
      }
    }
  }, [])

  if (!activeFx) {
    return null
  }

  return <div className={`coco-resume-fx-layer coco-resume-fx-${activeFx.fx}`} aria-hidden="true" />
}
