import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Volume2, VolumeX } from 'lucide-react'
import type { CocoThemeCustomAssets, CocoThemePreset } from './coco-theme-types'
import {
  extractImageContourPoints,
  renderEnergyCurtainTransition,
  renderNeonContourFrame
} from './coco-contour-trace-engine'
import {
  hasCocoThemeMedia,
  loadCocoThemeMedia,
  resolveEffectiveMediaSlots
} from './coco-theme-media-store'

type AnimeOpBootProps = {
  preset: CocoThemePreset
  assets: CocoThemeCustomAssets
  singleVideoDualUse: boolean
  voiceOn: boolean
  onToggleVoice: () => void
  onEnter: () => void
}

const OP_DURATION_MS = 4500
const CURTAIN_MS = 800
const VIDEO_LOAD_TIMEOUT_MS = 6000
const VIDEO_HARD_MAX_MS = 20000

export function CocoAnimeOpBootView({
  preset,
  assets,
  singleVideoDualUse,
  voiceOn,
  onToggleVoice,
  onEnter
}: AnimeOpBootProps): React.JSX.Element {
  const [elapsedMs, setElapsedMs] = useState(0)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoChecked, setVideoChecked] = useState(false)
  const [dissolving, setDissolving] = useState(false)
  const [videoReady, setVideoReady] = useState(false)
  const contourCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const curtainCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const pointsRef = useRef<Float32Array>(new Float32Array(0))
  const finishTriggeredRef = useRef(false)

  const finishWithCurtain = useCallback((): void => {
    if (finishTriggeredRef.current) {
      return
    }
    finishTriggeredRef.current = true
    setDissolving(true)
    const canvas = curtainCanvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) {
      onEnter()
      return
    }
    canvas.width = window.innerWidth
    canvas.height = window.innerHeight
    const startTs = performance.now()
    const step = (now: number): void => {
      const p = Math.min(1, (now - startTs) / CURTAIN_MS)
      renderEnergyCurtainTransition(ctx, canvas.width, canvas.height, p, preset.palette.accent)
      if (p < 1) {
        window.requestAnimationFrame(step)
      } else {
        onEnter()
      }
    }
    window.requestAnimationFrame(step)
  }, [onEnter, preset.palette.accent])

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    setVideoReady(false)
    finishTriggeredRef.current = false
    setDissolving(false)
    void (async () => {
      const status = await hasCocoThemeMedia(preset.id, 'bootVideo')
      const resolved = resolveEffectiveMediaSlots(status, singleVideoDualUse)
      if (!active) {
        return
      }
      if (resolved.bootSource) {
        const entry = await loadCocoThemeMedia(preset.id, resolved.bootSource)
        if (active && entry && entry.mimeType.startsWith('video/')) {
          objectUrl = URL.createObjectURL(entry.blob)
          setVideoUrl(objectUrl)
          setVideoChecked(true)
          return
        }
      }
      if (active) {
        setVideoUrl(preset.styleProfile.defaultVideoUrl || null)
        setVideoChecked(true)
      }
    })()
    return () => {
      active = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [preset.id, preset.styleProfile.defaultVideoUrl, singleVideoDualUse])

  // Hard timeout guard for video playback so a corrupt codec never stalls Coco launch.
  useEffect(() => {
    if (!videoUrl) {
      return
    }
    const loadGuard = window.setTimeout(() => {
      if (!videoReady) {
        finishWithCurtain()
      }
    }, VIDEO_LOAD_TIMEOUT_MS)
    const maxGuard = window.setTimeout(() => {
      finishWithCurtain()
    }, VIDEO_HARD_MAX_MS)
    return () => {
      window.clearTimeout(loadGuard)
      window.clearTimeout(maxGuard)
    }
  }, [videoUrl, videoReady, finishWithCurtain])

  const lineSrc = assets.artworkDataUrl ?? preset.styleProfile.lineartUrl

  // Extract contours once for the fallback Codex-style code-stream + neon-contour sequence.
  useEffect(() => {
    if (!videoChecked || videoUrl !== null || !lineSrc) {
      return
    }
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (!cancelled) {
        pointsRef.current = extractImageContourPoints(img, 260)
      }
    }
    img.src = lineSrc
    return () => {
      cancelled = true
    }
  }, [videoChecked, videoUrl, lineSrc])

  useEffect(() => {
    if (!videoChecked || videoUrl !== null) {
      return
    }
    let rafId = 0
    const startTs = performance.now()
    const tick = (now: number): void => {
      const dt = now - startTs
      setElapsedMs(dt)
      const canvas = contourCanvasRef.current
      const ctx = canvas?.getContext('2d')
      if (canvas && ctx) {
        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
          canvas.width = Math.max(1, canvas.clientWidth)
          canvas.height = Math.max(1, canvas.clientHeight)
        }
        const contourProgress = Math.max(0, Math.min(1, (dt - 250) / 2100))
        renderNeonContourFrame(
          ctx,
          canvas.width,
          canvas.height,
          pointsRef.current,
          contourProgress,
          preset.styleProfile.sparkColor,
          preset.styleProfile.sparkSecondary
        )
      }
      if (dt < OP_DURATION_MS) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        onEnter()
      }
    }
    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [
    videoChecked,
    videoUrl,
    onEnter,
    preset.styleProfile.sparkColor,
    preset.styleProfile.sparkSecondary
  ])

  if (videoUrl) {
    return (
      <div className="coco-boot-video-stage" onClick={finishWithCurtain}>
        <video
          src={videoUrl}
          autoPlay
          playsInline
          muted={!voiceOn}
          data-dissolving={dissolving ? 'true' : 'false'}
          onLoadedData={() => setVideoReady(true)}
          onEnded={finishWithCurtain}
          onError={finishWithCurtain}
          className="coco-boot-video-el"
        />
        <canvas ref={curtainCanvasRef} className="coco-boot-curtain-canvas" aria-hidden="true" />
        <div className="coco-boot-status-pill">正在进入 · {preset.label}</div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            finishWithCurtain()
          }}
          className="coco-boot-skip-pill"
        >
          <span>点击画面跳过</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    )
  }

  const palette = preset.palette
  const settleProgress = Math.max(0, Math.min(1, (elapsedMs - 3400) / 1100))
  const easedSettle = 1 - (1 - settleProgress) ** 3
  const revealImageAlpha = Math.max(0, Math.min(1, (elapsedMs - 2000) / 1200))
  const codeOpacity = Math.max(0, 1 - settleProgress * 1.5)
  const visibleCodeCount = Math.min(
    preset.boot.codeLines.length,
    Math.floor(Math.max(0, elapsedMs - 180) / 360) + 1
  )

  return (
    <div
      className="coco-boot-video-stage flex items-center justify-center"
      style={{ opacity: Math.max(0, 1 - easedSettle * 0.92) }}
      onClick={onEnter}
    >
      {/* Left: Codex-style streaming initialization code */}
      <div className="coco-boot-code-pane" style={{ opacity: codeOpacity }}>
        <div className="mb-3 text-xs tracking-widest" style={{ color: palette.accent }}>
          {preset.boot.systemTag}
        </div>
        {preset.boot.codeLines.slice(0, visibleCodeCount).map((line, index) => (
          <div
            key={line}
            style={{
              color: line.startsWith('//')
                ? palette.textMuted
                : index === visibleCodeCount - 1
                  ? palette.accent
                  : palette.messageAction
            }}
          >
            {line}
          </div>
        ))}
      </div>

      {/* Right: Neon contour tracing canvas + full-color reveal settling into workbench */}
      <canvas ref={contourCanvasRef} className="coco-boot-contour-canvas" aria-hidden="true" />
      {lineSrc ? (
        <img
          src={lineSrc}
          alt=""
          className="pointer-events-none absolute right-0 bottom-0 z-10 h-[86vh] w-auto object-contain"
          style={{
            opacity: revealImageAlpha * (0.9 - easedSettle * 0.35),
            transform: `translate3d(${(easedSettle * 4).toFixed(2)}vw, 0, 0)`
          }}
        />
      ) : null}

      <div className="coco-boot-status-pill">正在进入 · {preset.label}</div>

      <div
        className="fixed top-5 right-6 z-20 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onToggleVoice}
          className="coco-boot-skip-pill"
          aria-label={voiceOn ? '静音开机音效' : '开启开机音效'}
        >
          {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
        </button>
        <button type="button" onClick={onEnter} className="coco-boot-skip-pill">
          <span>跳过</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
