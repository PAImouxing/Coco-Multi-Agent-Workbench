import { useEffect, useState } from 'react'
import {
  COCO_THEME_CHANGED_EVENT,
  getActiveCocoThemeMode,
  getActiveCocoThemePreset,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  type CocoThemeAppearance,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemePreset
} from './coco-theme-presets'
import { CocoThemeArtworkSvg } from './CocoThemeArtworkSvg'

type BackdropSnapshot = {
  preset: CocoThemePreset
  mode: CocoThemeAppearance
  fx: CocoThemeFxSettings
  assets: CocoThemeCustomAssets
}

function readBackdropSnapshot(): BackdropSnapshot {
  const mode = getActiveCocoThemeMode()
  const preset = getActiveCocoThemePreset()
  return {
    preset,
    mode,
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
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-coco-theme', 'data-coco-fx']
    })
    return () => {
      window.removeEventListener(COCO_THEME_CHANGED_EVENT, sync)
      observer.disconnect()
    }
  }, [])

  if (!snapshot.fx.showArtwork) {
    return null
  }

  const palette = snapshot.preset.previews[snapshot.mode]

  return (
    <>
      {snapshot.fx.showMechaChrome ? (
        <div className="coco-theme-scan-beam" aria-hidden="true" />
      ) : null}
      <div className="coco-theme-artwork-backdrop" aria-hidden="true">
        <div className="coco-theme-artwork-plane">
          {snapshot.assets.artworkDataUrl ? (
            <img
              src={snapshot.assets.artworkDataUrl}
              alt=""
              className="coco-theme-artwork-custom-img"
            />
          ) : (
            <CocoThemeArtworkSvg
              themeId={snapshot.preset.id}
              strokeColor={palette.accent}
              accentColor={palette.messageAction}
            />
          )}
        </div>
      </div>
    </>
  )
}
