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
      attributeFilter: [
        'class',
        'data-coco-theme',
        'data-coco-fx',
        'data-coco-pattern',
        'data-coco-chrome'
      ]
    })
    return () => {
      window.removeEventListener(COCO_THEME_CHANGED_EVENT, sync)
      observer.disconnect()
    }
  }, [])

  const { preset, mode, fx, assets } = snapshot
  const palette = preset.previews[mode]
  const chrome = preset.styleProfile.chromeStyle
  const backdropSrc = assets.artworkDataUrl ?? preset.styleProfile.backdropUrl

  return (
    <>
      {fx.showMechaChrome ? <div className="coco-theme-scan-beam" aria-hidden="true" /> : null}

      {fx.showArtwork ? (
        <div className="coco-theme-artwork-backdrop" aria-hidden="true">
          {/* Built-in flagship high-res WebP artwork (or user custom override) */}
          <div className="coco-theme-artwork-plane">
            <img src={backdropSrc} alt="" className="coco-theme-artwork-custom-img" />
          </div>

          {/* Character-specific subtle animated atmosphere layer (no shared industrial template) */}
          {chrome === 'rhine-archive' ? (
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
            </div>
          ) : null}

          {chrome === 'miku-eq' ? (
            <div className="coco-miku-eq-layer">
              <div className="coco-miku-eq-bars">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
                  <span key={idx} className="coco-miku-eq-bar" />
                ))}
              </div>
            </div>
          ) : null}

          {chrome === 'arcane-circle' ? (
            <div className="coco-arcane-circle-layer">
              <svg viewBox="0 0 240 240" fill="none" className="coco-arcane-svg">
                <circle cx="120" cy="120" r="108" stroke="currentColor" strokeWidth="1" />
                <circle
                  cx="120"
                  cy="120"
                  r="94"
                  stroke="currentColor"
                  strokeWidth="0.7"
                  strokeDasharray="4 4"
                />
                <polygon points="120,22 204,168 36,168" stroke="currentColor" strokeWidth="0.9" />
                <polygon
                  points="120,218 204,72 36,72"
                  stroke="var(--coco-theme-action)"
                  strokeWidth="0.9"
                />
              </svg>
            </div>
          ) : null}

          {chrome === 'cyber-scan' ? <div className="coco-cyber-scan-layer" /> : null}

          {chrome === 'void-rings' ? (
            <div className="coco-void-rings-layer">
              <span className="coco-void-ring coco-void-ring-a" />
              <span className="coco-void-ring coco-void-ring-b" />
            </div>
          ) : null}

          {chrome === 'inazuma-electro' ? (
            <div className="coco-inazuma-layer">
              <CocoThemeEmblem
                themeId="raiden"
                color={palette.accent}
                accentColor={palette.messageAction}
                className="coco-inazuma-emblem"
              />
            </div>
          ) : null}

          {chrome === 'nerv-hex' || chrome === 'nerv-alert' || chrome === 'eva-grid' ? (
            <div className="coco-nerv-hud-layer">
              <span className="coco-nerv-hud-tag">{preset.boot.systemTag}</span>
            </div>
          ) : null}

          {/* Optional eye-care scrim to preserve text legibility */}
          {fx.contentScrim > 0 ? <div className="coco-theme-content-scrim" /> : null}
        </div>
      ) : null}
    </>
  )
}
