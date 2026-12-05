import { useCallback, useEffect, useRef, useState } from 'react'
import {
  COCO_BOOT_REPLAY_EVENT,
  getActiveCocoThemePreset,
  hasCocoBootPlayedInCurrentSession,
  hasCocoBootSequencePlayed,
  markCocoBootSequencePlayed,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  shouldRunCocoBootSequence,
  writeCocoThemeFxSettings,
  type CocoThemeCustomAssets,
  type CocoThemePreset
} from './coco-theme-presets'
import { CocoBootAudioController } from './coco-boot-audio'
import { CocoAnimeOpBootView } from './CocoAnimeOpBootView'

type ActiveBootState = {
  preset: CocoThemePreset
  assets: CocoThemeCustomAssets
  singleVideoDualUse: boolean
}

export function CocoBootSequenceOverlay(): React.JSX.Element | null {
  const [bootState, setBootState] = useState<ActiveBootState | null>(() => {
    const preset = getActiveCocoThemePreset()
    const mode = readCocoBootMode()
    if (
      !shouldRunCocoBootSequence(
        mode,
        hasCocoBootSequencePlayed(preset.id),
        hasCocoBootPlayedInCurrentSession()
      )
    ) {
      return null
    }
    const fx = readCocoThemeFxSettings()
    return {
      preset,
      assets: readCocoThemeCustomAssets(preset.id),
      singleVideoDualUse: fx.singleVideoDualUse
    }
  })
  const [exiting, setExiting] = useState(false)
  const [voiceOn, setVoiceOn] = useState(() => readCocoThemeFxSettings().voiceEnabled)
  const audioRef = useRef<CocoBootAudioController | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  const closeBoot = useCallback((): void => {
    if (!bootState || exiting) {
      return
    }
    setExiting(true)
    markCocoBootSequencePlayed(bootState.preset.id)
    audioRef.current?.stopAll()
    closeTimerRef.current = window.setTimeout(() => {
      setBootState(null)
      setExiting(false)
    }, 320)
  }, [bootState, exiting])

  useEffect(() => {
    const onReplay = (): void => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      const preset = getActiveCocoThemePreset()
      const fx = readCocoThemeFxSettings()
      setVoiceOn(fx.voiceEnabled)
      setExiting(false)
      setBootState({
        preset,
        assets: readCocoThemeCustomAssets(preset.id),
        singleVideoDualUse: fx.singleVideoDualUse
      })
    }
    window.addEventListener(COCO_BOOT_REPLAY_EVENT, onReplay)
    return () => {
      window.removeEventListener(COCO_BOOT_REPLAY_EVENT, onReplay)
    }
  }, [])

  useEffect(() => {
    if (!bootState) {
      return
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        closeBoot()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [bootState, closeBoot])

  useEffect(() => {
    if (!bootState || !voiceOn) {
      return
    }
    const controller = new CocoBootAudioController()
    audioRef.current = controller
    controller.playSynthCue(bootState.preset.boot.voice.synthPreset, 0)
    return () => {
      controller.stopAll()
      audioRef.current = null
    }
  }, [bootState, voiceOn])

  if (!bootState) {
    return null
  }

  const handleToggleVoice = (): void => {
    const next = !voiceOn
    setVoiceOn(next)
    writeCocoThemeFxSettings({ voiceEnabled: next })
    if (!next) {
      audioRef.current?.stopAll()
    }
  }

  return (
    <div
      className={
        exiting
          ? 'coco-boot-overlay coco-boot-exit-iris fixed inset-0 z-[120]'
          : 'coco-boot-overlay fixed inset-0 z-[120]'
      }
      role="dialog"
      aria-modal="true"
      aria-label={`${bootState.preset.label} 开机动画`}
    >
      <CocoAnimeOpBootView
        preset={bootState.preset}
        assets={bootState.assets}
        singleVideoDualUse={bootState.singleVideoDualUse}
        voiceOn={voiceOn}
        onToggleVoice={handleToggleVoice}
        onEnter={closeBoot}
      />
    </div>
  )
}
