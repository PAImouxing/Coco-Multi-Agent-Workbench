import { useEffect, useRef, useState } from 'react'
import {
  COCO_BOOT_ACTIVE_EVENT,
  COCO_THEME_CHANGED_EVENT,
  getActiveCocoThemePreset,
  readCocoThemeFxSettings
} from './coco-theme-presets'
import { shouldCocoBgmPlay } from './coco-theme-bgm-state'

const TARGET_BGM_VOLUME = 0.28
const FADE_OUT_MS = 200
const FADE_IN_MS = 300

type BgmSnapshot = {
  bgmUrl: string
  bgmEnabled: boolean
}

function readBgmSnapshot(): BgmSnapshot {
  const preset = getActiveCocoThemePreset()
  const fx = readCocoThemeFxSettings()
  return {
    bgmUrl: preset.styleProfile.bgmUrl,
    bgmEnabled: fx.bgmEnabled
  }
}

export function CocoThemeBgmPlayer(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<BgmSnapshot>(readBgmSnapshot)
  const [isVisible, setIsVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden
  )
  const [isFocused, setIsFocused] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.hasFocus()
  )
  const [isBootPlaying, setIsBootPlaying] = useState<boolean>(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fadeRafRef = useRef<number | null>(null)
  const pendingGestureUnlockRef = useRef<boolean>(false)

  useEffect(() => {
    const onThemeChange = (): void => {
      setSnapshot(readBgmSnapshot())
    }
    const onVisibilityChange = (): void => {
      setIsVisible(!document.hidden)
    }
    const onWindowBlur = (): void => {
      setIsFocused(false)
    }
    const onWindowFocus = (): void => {
      setIsFocused(true)
      setIsVisible(!document.hidden)
    }
    const onBootActive = (event: Event): void => {
      if (event instanceof CustomEvent && event.detail && typeof event.detail === 'object') {
        const active = 'active' in event.detail ? Boolean(event.detail.active) : false
        setIsBootPlaying(active)
      }
    }
    const onUnload = (): void => {
      const el = audioRef.current
      if (el) {
        el.pause()
      }
    }

    window.addEventListener(COCO_THEME_CHANGED_EVENT, onThemeChange)
    window.addEventListener(COCO_BOOT_ACTIVE_EVENT, onBootActive)
    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('focus', onWindowFocus)
    window.addEventListener('pagehide', onUnload)
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.removeEventListener(COCO_THEME_CHANGED_EVENT, onThemeChange)
      window.removeEventListener(COCO_BOOT_ACTIVE_EVENT, onBootActive)
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('focus', onWindowFocus)
      window.removeEventListener('pagehide', onUnload)
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  const shouldPlay = shouldCocoBgmPlay({
    bgmEnabled: snapshot.bgmEnabled,
    isDocumentVisible: isVisible,
    isWindowFocused: isFocused,
    isBootPlaying,
    hasTrackUrl: Boolean(snapshot.bgmUrl)
  })

  useEffect(() => {
    const el = audioRef.current
    if (!el) {
      return
    }

    const cancelFade = (): void => {
      if (fadeRafRef.current !== null) {
        window.cancelAnimationFrame(fadeRafRef.current)
        fadeRafRef.current = null
      }
    }

    const animateVolume = (
      from: number,
      to: number,
      durationMs: number,
      onComplete?: () => void
    ): void => {
      cancelFade()
      const start = performance.now()
      const step = (now: number): void => {
        const progress = Math.min(1, (now - start) / durationMs)
        el.volume = Math.max(0, Math.min(1, from + (to - from) * progress))
        if (progress < 1) {
          fadeRafRef.current = window.requestAnimationFrame(step)
        } else {
          fadeRafRef.current = null
          onComplete?.()
        }
      }
      fadeRafRef.current = window.requestAnimationFrame(step)
    }

    if (el.getAttribute('data-bgm-src') !== snapshot.bgmUrl) {
      el.setAttribute('data-bgm-src', snapshot.bgmUrl)
      el.src = snapshot.bgmUrl
      el.currentTime = 0
    }

    const startPlayback = (): void => {
      el.volume = 0
      void el
        .play()
        .then(() => {
          pendingGestureUnlockRef.current = false
          animateVolume(0, TARGET_BGM_VOLUME, FADE_IN_MS)
        })
        .catch(() => {
          pendingGestureUnlockRef.current = true
        })
    }

    if (shouldPlay) {
      if (el.paused) {
        startPlayback()
      } else if (el.volume < TARGET_BGM_VOLUME) {
        animateVolume(el.volume, TARGET_BGM_VOLUME, FADE_IN_MS)
      }
    } else if (!el.paused) {
      animateVolume(el.volume, 0, FADE_OUT_MS, () => {
        el.pause()
      })
    } else {
      cancelFade()
      el.volume = 0
    }

    const onUserGesture = (): void => {
      if (pendingGestureUnlockRef.current && shouldPlay && el.paused) {
        startPlayback()
      }
    }

    window.addEventListener('pointerdown', onUserGesture)
    window.addEventListener('keydown', onUserGesture)

    return () => {
      cancelFade()
      window.removeEventListener('pointerdown', onUserGesture)
      window.removeEventListener('keydown', onUserGesture)
    }
  }, [shouldPlay, snapshot.bgmUrl])

  return (
    <audio
      ref={audioRef}
      loop
      preload="auto"
      data-coco-bgm-player="true"
      data-coco-bgm-active={shouldPlay ? 'playing' : 'paused'}
      aria-hidden="true"
    />
  )
}
