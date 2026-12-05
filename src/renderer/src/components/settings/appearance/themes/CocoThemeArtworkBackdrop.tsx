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
import { CocoThemeEmblem } from './CocoThemeEmblem'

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
      attributeFilter: ['class', 'data-coco-theme', 'data-coco-fx', 'data-coco-pattern']
    })
    return () => {
      window.removeEventListener(COCO_THEME_CHANGED_EVENT, sync)
      observer.disconnect()
    }
  }, [])

  const { preset, mode, fx, assets } = snapshot
  const palette = preset.previews[mode]

  return (
    <>
      {fx.showMechaChrome ? <div className="coco-theme-scan-beam" aria-hidden="true" /> : null}

      {fx.showArtwork ? (
        <div className="coco-theme-artwork-backdrop" aria-hidden="true">
          {/* Rhine-Lab inspired architectural archive blueprint layer */}
          {fx.backdropPattern === 'grid' ? (
            <div className="coco-archive-grid-layer">
              <div className="coco-archive-cols">
                <span>A-01</span>
                <span>B-02</span>
                <span>C-03</span>
                <span>D-04</span>
              </div>
              <div className="coco-archive-hatch-cell" />
              <div className="coco-archive-stamp">
                <CocoThemeEmblem
                  themeId={preset.id}
                  color={palette.accent}
                  accentColor={palette.messageAction}
                  className="size-7"
                />
                <div className="coco-archive-stamp-meta">
                  <span className="coco-archive-stamp-tag">{preset.boot.systemTag}</span>
                  <div className="coco-archive-barcode" />
                </div>
              </div>
              <div className="coco-archive-watermark">{preset.watermarkText}</div>
            </div>
          ) : null}

          {fx.backdropPattern === 'diagonal' ? (
            <div className="coco-archive-diagonal-layer">
              <div className="coco-archive-watermark">{preset.watermarkText}</div>
            </div>
          ) : null}

          {fx.backdropPattern === 'horizon' ? (
            <div className="coco-archive-horizon-layer">
              <div className="coco-archive-horizon-line" />
              <div className="coco-archive-watermark">{preset.watermarkText}</div>
            </div>
          ) : null}

          {/* User-imported custom character lineart / wallpaper */}
          {assets.artworkDataUrl ? (
            <div className="coco-theme-artwork-plane">
              <img src={assets.artworkDataUrl} alt="" className="coco-theme-artwork-custom-img" />
            </div>
          ) : null}

          {/* Optional eye-care scrim to preserve text legibility over rich wallpapers */}
          {fx.contentScrim > 0 ? <div className="coco-theme-content-scrim" /> : null}
        </div>
      ) : null}
    </>
  )
}
