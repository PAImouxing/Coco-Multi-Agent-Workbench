import { useEffect, useRef, useState } from 'react'
import {
  COCO_THEME_CHANGED_EVENT,
  getActiveCocoThemePreset,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemePreset
} from './coco-theme-presets'
import { createAuroraRainController } from './coco-contour-trace-engine'
import {
  hasCocoThemeMedia,
  loadCocoThemeMedia,
  resolveEffectiveMediaSlots
} from './coco-theme-media-store'
import { CocoThemeUnitWatermark } from './CocoThemeUnitWatermark'

type BackdropSnapshot = {
  preset: CocoThemePreset
  fx: CocoThemeFxSettings
  assets: CocoThemeCustomAssets
}

type ActiveWallpaperMedia = {
  url: string
  isVideo: boolean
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
  const [media, setMedia] = useState<ActiveWallpaperMedia | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const auroraCanvasRef = useRef<HTMLCanvasElement | null>(null)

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

  // Resolve IndexedDB live wallpaper (or dual-use boot video) for the active theme.
  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    void (async () => {
      const status = await hasCocoThemeMedia(preset.id, 'wallpaper')
      const resolved = resolveEffectiveMediaSlots(status, fx.singleVideoDualUse)
      if (!active) {
        return
      }
      if (resolved.wallpaperSource) {
        const entry = await loadCocoThemeMedia(preset.id, resolved.wallpaperSource)
        if (active && entry) {
          objectUrl = URL.createObjectURL(entry.blob)
          setMedia({ url: objectUrl, isVideo: entry.mimeType.startsWith('video/') })
          return
        }
      }
      if (active) {
        setMedia(
          preset.styleProfile.defaultVideoUrl
            ? { url: preset.styleProfile.defaultVideoUrl, isVideo: true }
            : null
        )
      }
    })()
    return () => {
      active = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [preset.id, preset.styleProfile.defaultVideoUrl, fx.singleVideoDualUse, snapshot])

  const hasGlassBackdrop = Boolean(fx.showArtwork && (media !== null || assets.artworkDataUrl))

  useEffect(() => {
    document.documentElement.dataset.cocoVideoBg = hasGlassBackdrop ? 'on' : 'off'
    return () => {
      document.documentElement.dataset.cocoVideoBg = 'off'
    }
  }, [hasGlassBackdrop])

  // Pause 4K background video immediately when hidden so GPU drops to 0fps.
  useEffect(() => {
    if (!media?.isVideo || !fx.showArtwork) {
      return
    }
    const syncPlayback = (): void => {
      const el = videoRef.current
      if (!el) {
        return
      }
      if (document.hidden) {
        el.pause()
      } else {
        void el.play().catch(() => undefined)
      }
    }
    document.addEventListener('visibilitychange', syncPlayback)
    syncPlayback()
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback)
    }
  }, [media, fx.showArtwork])

  // Lightweight aurora data rain overlay (auto-pauses when hidden).
  useEffect(() => {
    if (!fx.showArtwork || !fx.auroraRainEnabled) {
      return
    }
    const canvas = auroraCanvasRef.current
    if (!canvas) {
      return
    }
    const resize = (): void => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)
    const controller = createAuroraRainController(canvas, preset.palette.accent)
    controller.start()
    return () => {
      window.removeEventListener('resize', resize)
      controller.destroy()
    }
  }, [fx.showArtwork, fx.auroraRainEnabled, preset.palette.accent])

  const customArtwork = assets.artworkDataUrl
  const lineartSrc = preset.styleProfile.lineartUrl ?? null

  return (
    <>
      {fx.showMechaChrome ? <div className="coco-theme-scan-beam" aria-hidden="true" /> : null}

      {fx.showArtwork && media ? (
        <div
          className="coco-theme-artwork-backdrop"
          data-coco-backdrop-theme={preset.id}
          aria-hidden="true"
        >
          {media.isVideo ? (
            <video
              ref={videoRef}
              src={media.url}
              autoPlay
              loop
              muted
              playsInline
              className="coco-theme-video-backdrop"
            />
          ) : (
            <div className="coco-theme-artwork-plane">
              <img src={media.url} alt="" className="coco-theme-artwork-custom-img" />
            </div>
          )}
          {fx.auroraRainEnabled ? (
            <canvas ref={auroraCanvasRef} className="coco-theme-aurora-canvas" />
          ) : null}
        </div>
      ) : fx.showArtwork && customArtwork ? (
        <div className="coco-theme-artwork-backdrop" aria-hidden="true">
          <div className="coco-theme-artwork-plane">
            <img src={customArtwork} alt="" className="coco-theme-artwork-custom-img" />
          </div>
          {fx.auroraRainEnabled ? (
            <canvas ref={auroraCanvasRef} className="coco-theme-aurora-canvas" />
          ) : null}
        </div>
      ) : fx.showArtwork ? (
        <div
          className="coco-theme-artwork-backdrop"
          data-coco-backdrop-theme={preset.id}
          aria-hidden="true"
        >
          {lineartSrc ? (
            <img src={lineartSrc} alt="" className="coco-eva-portrait-lineart" />
          ) : null}
          <div className="coco-eva-geometry-watermark">
            <CocoThemeUnitWatermark themeId={preset.id} />
          </div>
          {fx.auroraRainEnabled ? (
            <canvas ref={auroraCanvasRef} className="coco-theme-aurora-canvas" />
          ) : null}
        </div>
      ) : null}
    </>
  )
}
