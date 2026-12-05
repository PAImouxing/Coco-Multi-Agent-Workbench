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
import { CocoThemeUnitWatermark } from './CocoThemeUnitWatermark'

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
  const isAsuka = preset.id === 'asuka'
  const customArtwork = assets.artworkDataUrl
  const lineartSrc = preset.styleProfile.lineartUrl ?? null

  return (
    <>
      {fx.showMechaChrome ? <div className="coco-theme-scan-beam" aria-hidden="true" /> : null}

      {/* EVA-02 outer-edge hairline hazard strip (strictly on window perimeter, never on cards) */}
      {fx.showMechaChrome && isAsuka ? (
        <div className="coco-eva-outer-edge" aria-hidden="true" />
      ) : null}

      {fx.showArtwork && customArtwork ? (
        <div className="coco-theme-artwork-backdrop" aria-hidden="true">
          <div
            className="coco-theme-artwork-plane"
            style={{ opacity: Math.max(0, Math.min(0.85, fx.artworkOpacity / 100)) }}
          >
            <img src={customArtwork} alt="" className="coco-theme-artwork-custom-img" />
          </div>
        </div>
      ) : fx.showArtwork ? (
        <div
          className="coco-theme-artwork-backdrop"
          data-coco-backdrop-theme={preset.id}
          aria-hidden="true"
        >
          {lineartSrc ? (
            <img
              src={lineartSrc}
              alt=""
              className="coco-eva-portrait-lineart"
              style={{ opacity: Math.max(0, Math.min(0.85, fx.artworkOpacity / 100)) }}
            />
          ) : null}
          <div className="coco-eva-geometry-watermark">
            <CocoThemeUnitWatermark themeId={preset.id} />
          </div>
        </div>
      ) : null}
    </>
  )
}
