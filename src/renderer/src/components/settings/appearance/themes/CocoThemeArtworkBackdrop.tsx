import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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

type BackdropSnapshot = {
  preset: CocoThemePreset
  fx: CocoThemeFxSettings
  assets: CocoThemeCustomAssets
}

type ActiveWallpaperMedia = {
  url: string
  isVideo: boolean
  loopStart?: number
  loopEnd?: number
}

function readBackdropSnapshot(): BackdropSnapshot {
  const preset = getActiveCocoThemePreset()
  return {
    preset,
    fx: readCocoThemeFxSettings(),
    assets: readCocoThemeCustomAssets(preset.id)
  }
}

function buildBuiltinMedia(preset: CocoThemePreset): ActiveWallpaperMedia | null {
  if (!preset.styleProfile.defaultVideoUrl) {
    return null
  }
  return {
    url: preset.styleProfile.defaultVideoUrl,
    isVideo: true,
    loopStart: preset.styleProfile.bgLoopStart,
    loopEnd: preset.styleProfile.bgLoopEnd
  }
}

export function CocoThemeArtworkBackdrop(): React.JSX.Element | null {
  const [snapshot, setSnapshot] = useState<BackdropSnapshot>(readBackdropSnapshot)
  const [media, setMedia] = useState<ActiveWallpaperMedia | null>(() =>
    buildBuiltinMedia(readBackdropSnapshot().preset)
  )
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

  // Synchronously show built-in dynamic video first, then override if user imported custom IndexedDB media.
  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    setMedia(buildBuiltinMedia(preset))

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
        }
      }
    })()

    return () => {
      active = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [preset, fx.singleVideoDualUse])

  const hasGlassBackdrop = Boolean(fx.showArtwork && (media !== null || assets.artworkDataUrl))

  useEffect(() => {
    document.documentElement.dataset.cocoVideoBg = hasGlassBackdrop ? 'on' : 'off'
    return () => {
      document.documentElement.dataset.cocoVideoBg = 'off'
    }
  }, [hasGlassBackdrop])

  // Pause background video when window is hidden or loses focus to save GPU, and keep highlight loop bounds.
  useEffect(() => {
    if (!media?.isVideo || !fx.showArtwork) {
      return
    }
    const el = videoRef.current
    if (!el) {
      return
    }
    const loopStart = media.loopStart
    const loopEnd = media.loopEnd

    const seekToLoopStart = (): void => {
      if (typeof loopStart === 'number' && el.currentTime < loopStart) {
        el.currentTime = loopStart
      }
    }

    const onTimeUpdate = (): void => {
      if (
        typeof loopStart === 'number' &&
        typeof loopEnd === 'number' &&
        el.currentTime >= loopEnd
      ) {
        el.currentTime = loopStart
      }
    }

    const syncPlayback = (): void => {
      if (document.hidden) {
        el.pause()
      } else {
        seekToLoopStart()
        void el.play().catch(() => undefined)
      }
    }

    el.addEventListener('loadedmetadata', seekToLoopStart)
    el.addEventListener('timeupdate', onTimeUpdate)
    document.addEventListener('visibilitychange', syncPlayback)
    syncPlayback()

    return () => {
      el.removeEventListener('loadedmetadata', seekToLoopStart)
      el.removeEventListener('timeupdate', onTimeUpdate)
      document.removeEventListener('visibilitychange', syncPlayback)
    }
  }, [media, fx.showArtwork])

  // Lightweight optional aurora overlay (off by default for clean anime video quality).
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

  const backdropNode =
    fx.showArtwork && media ? (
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
    ) : null

  return (
    <>
      {backdropNode && typeof document !== 'undefined'
        ? createPortal(backdropNode, document.body)
        : null}
    </>
  )
}
