import { useEffect, useState } from 'react'
import {
  COCO_THEME_CHANGED_EVENT,
  getActiveCocoThemePreset,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemePreset
} from './coco-theme-presets'

type BackdropSnapshot = {
  preset: CocoThemePreset
  fx: CocoThemeFxSettings
  assets: CocoThemeCustomAssets
}

function readBackdropSnapshot(): BackdropSnapshot {
  const preset = getActiveCocoThemePreset()
  return {
    preset,
    fx: readCocoThemeFxSettings(),
    assets: readCocoThemeCustomAssets(preset.id)
  }
}

export function CocoThemeArtworkBackdrop(): React.JSX.Element | null {
  const [snapshot, setSnapshot] = useState<BackdropSnapshot>(readBackdropSnapshot)

  useEffect(() => {
    const sync = (): void => {
      setSnapshot(readBackdropSnapshot())
    }
    window.addEventListener(COCO_THEME_CHANGED_EVENT, sync)
    return () => {
      window.removeEventListener(COCO_THEME_CHANGED_EVENT, sync)
    }
  }, [])

  const { preset, fx, assets } = snapshot
  const isDarkTheme = preset.lockedMode === 'dark'
  // Light themes stay razor-sharp pure/warm white with zero dark backdrop haze unless user explicitly uploads custom art
  const backdropSrc =
    assets.artworkDataUrl ?? (isDarkTheme ? preset.styleProfile.backdropUrl : null)

  return (
    <>
      {fx.showMechaChrome ? <div className="coco-theme-scan-beam" aria-hidden="true" /> : null}

      {fx.showArtwork && backdropSrc ? (
        <div className="coco-theme-artwork-backdrop" aria-hidden="true">
          <div className="coco-theme-artwork-plane">
            <img src={backdropSrc} alt="" className="coco-theme-artwork-custom-img" />
          </div>
        </div>
      ) : null}

      {fx.showMechaChrome && preset.id === 'miku' ? (
        <div className="coco-miku-eq-layer" aria-hidden="true">
          <div className="coco-miku-eq-bars">
            {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
              <span key={idx} className="coco-miku-eq-bar" />
            ))}
          </div>
        </div>
      ) : null}

      {fx.showMechaChrome ? (
        <div className="coco-corner-badge" aria-hidden="true">
          <span>{preset.styleProfile.statusBadge}</span>
        </div>
      ) : null}
    </>
  )
}
