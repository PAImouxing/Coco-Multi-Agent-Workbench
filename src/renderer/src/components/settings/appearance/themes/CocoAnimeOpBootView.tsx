import { useEffect, useState } from 'react'
import { ChevronRight, Volume2, VolumeX } from 'lucide-react'
import nervLogoUrl from '../../../../assets/coco-themes/nerv-logo.svg'
import type { CocoThemeCustomAssets, CocoThemePreset } from './coco-theme-types'
import { loadCocoBootVideoBlob } from './coco-boot-video-store'
import { CocoThemeUnitWatermark } from './CocoThemeUnitWatermark'

type AnimeOpBootProps = {
  preset: CocoThemePreset
  assets: CocoThemeCustomAssets
  voiceOn: boolean
  onToggleVoice: () => void
  onEnter: () => void
}

const OP_DURATION_MS = 4200

const SUBTITLES: Record<string, string> = {
  asuka: 'Ready to rewrite the boundary?',
  unit00: 'Quiet clarity, ready to begin.',
  miku: 'Resonance locked at 39.0 Hz.',
  lucy: 'Neural link established.',
  raiden: 'Stillness within eternity.',
  rhine: 'Archive clearance verified.'
}

export function CocoAnimeOpBootView({
  preset,
  assets,
  voiceOn,
  onToggleVoice,
  onEnter
}: AnimeOpBootProps): React.JSX.Element {
  const [elapsedMs, setElapsedMs] = useState(0)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [videoChecked, setVideoChecked] = useState(false)

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    void loadCocoBootVideoBlob(preset.id).then((blob) => {
      if (!active) {
        return
      }
      if (blob) {
        objectUrl = URL.createObjectURL(blob)
        setVideoUrl(objectUrl)
      }
      setVideoChecked(true)
    })
    return () => {
      active = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [preset.id])

  useEffect(() => {
    if (!videoChecked || videoUrl !== null) {
      return
    }
    let rafId = 0
    const startTs = performance.now()
    const tick = (now: number): void => {
      const dt = now - startTs
      setElapsedMs(dt)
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
  }, [videoChecked, videoUrl, onEnter])

  if (videoUrl) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-[#060608]">
        <video
          src={videoUrl}
          autoPlay
          playsInline
          muted={!voiceOn}
          onEnded={onEnter}
          className="h-full w-full object-cover"
        />
        <button
          type="button"
          onClick={onEnter}
          className="fixed top-5 right-6 z-20 inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-black/45 px-3.5 py-1.5 text-xs font-medium text-white/90 backdrop-blur-md transition-colors hover:bg-black/70"
        >
          <span>跳过</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    )
  }

  const isLight = preset.lockedMode === 'light'
  const isEva = preset.id === 'asuka' || preset.id === 'unit00'
  const palette = preset.palette
  const lineSrc = assets.artworkDataUrl ?? preset.styleProfile.lineartUrl

  // Seamless one-shot timeline (zero ugly filters, 100% same-source lineart settling into workbench):
  // 0.0s - 1.3s: Clean crest + unit watermark emerge on exact workbench canvas color
  // 1.3s - 3.1s: Same crisp portrait lineart rises smoothly at center-right + minimal serif quote
  // 3.1s - 4.2s: Lineart glides into exact workbench right-pane position as backdrop fades out
  const crestAlpha =
    elapsedMs < 1100 ? Math.min(1, elapsedMs / 450) : Math.max(0, 1 - (elapsedMs - 1100) / 480)
  const lineReveal = Math.max(0, Math.min(1, (elapsedMs - 1150) / 900))
  const settleProgress = Math.max(0, Math.min(1, (elapsedMs - 3050) / 1050))
  const easedSettle = 1 - (1 - settleProgress) ** 3
  const quoteAlpha =
    elapsedMs < 1700
      ? 0
      : elapsedMs < 3050
        ? Math.min(1, (elapsedMs - 1700) / 500)
        : Math.max(0, 1 - settleProgress * 1.4)
  const overlayBgAlpha = Math.max(0, 1 - easedSettle * 0.92)
  const lineTranslateX = easedSettle * 14
  const lineOpacity = isLight
    ? lineReveal * (0.42 - easedSettle * 0.16)
    : lineReveal * (0.82 - easedSettle * 0.34)
  const subtitle = SUBTITLES[preset.id] ?? 'Ready to begin.'

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{
        backgroundColor: palette.canvas,
        color: palette.text,
        opacity: overlayBgAlpha
      }}
    >
      {/* Same-source precision geometric unit watermark */}
      <div
        className="pointer-events-none absolute flex items-center justify-center"
        style={{
          width: 'min(54vw, 560px)',
          height: 'min(54vw, 560px)',
          color: palette.accent,
          opacity: isLight ? 0.14 : 0.15,
          transform: `scale(${(0.94 + lineReveal * 0.06).toFixed(3)}) translateX(${(-easedSettle * 10).toFixed(1)}vw)`
        }}
      >
        <CocoThemeUnitWatermark themeId={preset.id} />
      </div>

      {/* Stage 1: Official crisp NERV emblem (EVA dual) + minimal workbench title */}
      {crestAlpha > 0.01 ? (
        <div
          className="pointer-events-none relative z-10 flex flex-col items-center gap-4 text-center"
          style={{
            opacity: crestAlpha,
            transform: `translateY(${((1 - crestAlpha) * 8).toFixed(1)}px)`
          }}
        >
          {isEva ? (
            <img
              src={nervLogoUrl}
              alt="NERV"
              className="h-28 w-32 object-contain"
              style={
                preset.id === 'unit00' ? { filter: 'hue-rotate(195deg) saturate(0.85)' } : undefined
              }
            />
          ) : null}
          <div className="font-serif text-3xl font-bold tracking-[0.22em]">
            {preset.watermarkText}
          </div>
          <div
            className="font-mono text-[11px] tracking-[0.28em]"
            style={{ color: palette.textMuted }}
          >
            COCO MULTI-AGENT WORKBENCH
          </div>
        </div>
      ) : null}

      {/* Stage 2 -> 3: Exact same high-res lineart that glides seamlessly into workbench backdrop */}
      {lineSrc ? (
        <img
          src={lineSrc}
          alt=""
          className="pointer-events-none absolute bottom-0 h-[86vh] w-auto object-contain"
          style={{
            opacity: lineOpacity,
            transform: `translate3d(${lineTranslateX.toFixed(2)}vw, ${((1 - lineReveal) * 28).toFixed(1)}px, 0)`
          }}
        />
      ) : null}

      {/* Restrained editorial serif subtitle */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-14 z-10 flex flex-col items-center gap-1.5 px-8 text-center"
        style={{
          opacity: quoteAlpha,
          transform: `translateY(${((1 - quoteAlpha) * 10).toFixed(1)}px)`
        }}
      >
        <div className="font-serif text-2xl font-medium italic tracking-[0.06em]">{subtitle}</div>
        <div
          className="font-mono text-[10px] tracking-[0.26em]"
          style={{ color: palette.textMuted }}
        >
          {preset.watermarkText} · COCO WORKBENCH
        </div>
      </div>

      {/* Minimal top-right controls */}
      <div className="fixed top-5 right-6 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleVoice}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs backdrop-blur-md transition-opacity hover:opacity-80"
          style={{
            borderColor: palette.border,
            backgroundColor: palette.surface,
            color: palette.textMuted
          }}
        >
          {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={onEnter}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3.5 py-1.5 text-xs font-medium backdrop-blur-md transition-opacity hover:opacity-80"
          style={{
            borderColor: palette.border,
            backgroundColor: palette.surface,
            color: palette.text
          }}
        >
          <span>跳过</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
