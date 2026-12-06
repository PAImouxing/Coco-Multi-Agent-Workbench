import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Volume2, VolumeX } from 'lucide-react'
import type { CocoThemeCustomAssets, CocoThemePreset } from './coco-theme-types'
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

const SOFT_INTRO_MS = 2800
const DISSOLVE_MS = 720
const VIDEO_LOAD_TIMEOUT_MS = 6000
const VIDEO_HARD_MAX_MS = 22000

function getInitialBootVideoUrl(preset: CocoThemePreset): string | null {
  return preset.styleProfile.defaultBootVideoUrl ?? preset.styleProfile.defaultVideoUrl ?? null
}

export function CocoAnimeOpBootView({
  preset,
  singleVideoDualUse,
  voiceOn,
  onToggleVoice,
  onEnter
}: AnimeOpBootProps): React.JSX.Element {
  // Synchronously derive built-in boot video URL so frame 0 never flashes a blank screen.
  const [customVideoUrl, setCustomVideoUrl] = useState<string | null>(null)
  const [dissolving, setDissolving] = useState(false)
  const [videoReady, setVideoReady] = useState(false)
  const finishTriggeredRef = useRef(false)
  const finishTimerRef = useRef<number | null>(null)
  const videoUrl = customVideoUrl ?? getInitialBootVideoUrl(preset)

  const triggerDissolveExit = useCallback((): void => {
    if (finishTriggeredRef.current) {
      return
    }
    finishTriggeredRef.current = true
    setDissolving(true)
    finishTimerRef.current = window.setTimeout(() => {
      onEnter()
    }, DISSOLVE_MS)
  }, [onEnter])

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current)
      }
    }
  }, [])

  // Check if user imported a custom IndexedDB boot video; otherwise keep synchronous built-in video.
  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    finishTriggeredRef.current = false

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
          setCustomVideoUrl(objectUrl)
          return
        }
      }
      if (active) {
        setCustomVideoUrl(null)
      }
    })()

    return () => {
      active = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [preset.id, singleVideoDualUse])

  const isSoftIntro = !preset.styleProfile.bootHasIndependentVideo

  // Guard timeouts: soft-intro finishes smoothly after 2.8s; independent video never stalls launch.
  useEffect(() => {
    if (!videoUrl) {
      triggerDissolveExit()
      return
    }
    const timers: number[] = []
    if (isSoftIntro) {
      timers.push(window.setTimeout(triggerDissolveExit, SOFT_INTRO_MS))
    } else {
      timers.push(
        window.setTimeout(() => {
          if (!videoReady) {
            triggerDissolveExit()
          }
        }, VIDEO_LOAD_TIMEOUT_MS)
      )
      timers.push(window.setTimeout(triggerDissolveExit, VIDEO_HARD_MAX_MS))
    }
    return () => {
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [videoUrl, videoReady, isSoftIntro, triggerDissolveExit])

  return (
    <div className="coco-boot-video-stage" onClick={triggerDissolveExit}>
      {videoUrl ? (
        <video
          src={videoUrl}
          autoPlay
          playsInline
          loop={isSoftIntro}
          muted={!voiceOn || isSoftIntro}
          data-dissolving={dissolving ? 'true' : 'false'}
          data-soft-intro={isSoftIntro ? 'true' : 'false'}
          onLoadedData={() => setVideoReady(true)}
          onTimeUpdate={(event) => {
            if (isSoftIntro || finishTriggeredRef.current) {
              return
            }
            const el = event.currentTarget
            if (el.duration && el.duration - el.currentTime <= 0.85) {
              triggerDissolveExit()
            }
          }}
          onEnded={triggerDissolveExit}
          onError={triggerDissolveExit}
          className="coco-boot-video-el"
        />
      ) : null}

      <div
        className="fixed right-6 bottom-5 z-25 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {!isSoftIntro ? (
          <button
            type="button"
            onClick={onToggleVoice}
            className="coco-boot-skip-pill static"
            aria-label={voiceOn ? '静音片头声音' : '开启片头声音'}
          >
            {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
          </button>
        ) : null}
        <button type="button" onClick={triggerDissolveExit} className="coco-boot-skip-pill static">
          <span>跳过</span>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
