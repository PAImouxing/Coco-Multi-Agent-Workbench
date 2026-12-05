import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/class-names'
import {
  COCO_BOOT_REPLAY_EVENT,
  getActiveCocoThemePreset,
  hasCocoBootSequencePlayed,
  markCocoBootSequencePlayed,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  shouldRunCocoBootSequence,
  writeCocoThemeFxSettings,
  type CocoBootExitFx,
  type CocoThemeCustomAssets,
  type CocoThemePreset
} from './coco-theme-presets'
import { CocoBootAudioController } from './coco-boot-audio'
import { CocoAnimeOpBootView } from './CocoAnimeOpBootView'
import { CocoMikuBootView } from './CocoMikuBootView'

type ActiveBootState = {
  preset: CocoThemePreset
  assets: CocoThemeCustomAssets
  exitFx: CocoBootExitFx
}

export function CocoBootSequenceOverlay(): React.JSX.Element | null {
  const [bootState, setBootState] = useState<ActiveBootState | null>(() => {
    const preset = getActiveCocoThemePreset()
    const mode = readCocoBootMode()
    if (!shouldRunCocoBootSequence(mode, hasCocoBootSequencePlayed(preset.id))) {
      return null
    }
    const fx = readCocoThemeFxSettings()
    return {
      preset,
      assets: readCocoThemeCustomAssets(preset.id),
      exitFx: fx.bootExitFx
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
    }, 340)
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
        exitFx: fx.bootExitFx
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
      if (e.key === 'Escape') {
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

  const { preset, assets, exitFx } = bootState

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
      className={cn(
        'coco-boot-overlay fixed inset-0 z-[120]',
        exiting ? `coco-boot-exit-${exitFx}` : ''
      )}
      role="dialog"
      aria-modal="true"
      aria-label={`${preset.label} 开机仪式`}
    >
      {preset.id === 'miku' ? (
        <CocoMikuBootView
          preset={preset}
          assets={assets}
          voiceOn={voiceOn}
          onToggleVoice={handleToggleVoice}
          onEnter={closeBoot}
        />
      ) : (
        <CocoAnimeOpBootView
          preset={preset}
          assets={assets}
          voiceOn={voiceOn}
          onToggleVoice={handleToggleVoice}
          onEnter={closeBoot}
        />
      )}
    </div>
  )
}
