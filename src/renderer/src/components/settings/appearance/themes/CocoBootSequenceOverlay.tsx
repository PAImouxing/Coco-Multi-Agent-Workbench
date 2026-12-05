import { useCallback, useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { CocoInteractiveBootStage } from './CocoInteractiveBootStage'
import { CocoThemeEmblem } from './CocoThemeEmblem'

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
  const [unlocked, setUnlocked] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [voiceOn, setVoiceOn] = useState(() => readCocoThemeFxSettings().voiceEnabled)
  const audioRef = useRef<CocoBootAudioController | null>(null)
  const exitTimerRef = useRef<number | null>(null)

  const closeBoot = useCallback((): void => {
    if (exiting) {
      return
    }
    audioRef.current?.stopAll()
    setExiting(true)
    exitTimerRef.current = window.setTimeout(() => {
      setBootState((prev) => {
        if (prev) {
          markCocoBootSequencePlayed(prev.preset.id)
        }
        return null
      })
      setExiting(false)
    }, 420)
  }, [exiting])

  const startBoot = useCallback((): void => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }
    const preset = getActiveCocoThemePreset()
    const fx = readCocoThemeFxSettings()
    setUnlocked(false)
    setExiting(false)
    setVoiceOn(fx.voiceEnabled)
    setBootState({
      preset,
      assets: readCocoThemeCustomAssets(preset.id),
      exitFx: fx.bootExitFx
    })
  }, [])

  useEffect(() => {
    window.addEventListener(COCO_BOOT_REPLAY_EVENT, startBoot)
    return () => {
      window.removeEventListener(COCO_BOOT_REPLAY_EVENT, startBoot)
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current)
      }
    }
  }, [startBoot])

  useEffect(() => {
    if (!bootState) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeBoot()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bootState, closeBoot])

  useEffect(() => {
    if (!bootState || !voiceOn) {
      return
    }
    const controller = new CocoBootAudioController()
    audioRef.current = controller
    if (bootState.assets.audioDataUrl) {
      controller.playCustomAudio(bootState.assets.audioDataUrl)
    } else {
      controller.playSynthCue(bootState.preset.boot.voice.synthPreset, 0)
      void controller.speakCueAndWait(bootState.preset.boot, bootState.preset.boot.cues[0])
    }
    return () => {
      controller.stopAll()
      audioRef.current = null
    }
  }, [bootState, voiceOn])

  if (!bootState) {
    return null
  }

  const { preset, assets, exitFx } = bootState
  const palette = preset.palette
  const boot = preset.boot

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
        'coco-boot-overlay fixed inset-0 z-[120] flex items-center justify-center px-6 py-8',
        exiting ? `coco-boot-exit-${exitFx}` : ''
      )}
      style={{ backgroundColor: palette.canvas, color: palette.text }}
      role="dialog"
      aria-modal="true"
      aria-label={`${preset.label} 交互式开机启动台`}
    >
      {/* Top bar: system tag + mute + instant skip */}
      <div className="absolute top-5 right-6 left-6 flex items-center justify-between">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold tracking-widest"
          style={{ borderColor: palette.border, backgroundColor: palette.surface }}
        >
          <span
            className="size-2 rounded-full"
            style={{ backgroundColor: unlocked ? palette.accent : palette.messageAction }}
          />
          {boot.systemTag}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="xs" onClick={handleToggleVoice}>
            {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            {voiceOn ? '音效开' : '已静音'}
          </Button>
          <Button type="button" variant="ghost-muted" size="xs" onClick={closeBoot}>
            <X className="size-3.5" />
            直接跳过 (Esc)
          </Button>
        </div>
      </div>

      {/* Main interactive boot panel */}
      <div className="relative z-10 flex w-full max-w-xl flex-col items-center gap-5">
        <div className="flex items-center gap-4">
          {assets.avatarDataUrl ? (
            <img
              src={assets.avatarDataUrl}
              alt={boot.pilotName}
              className="size-16 rounded-full border-2 object-cover"
              style={{ borderColor: palette.accent }}
            />
          ) : (
            <div
              className="flex size-16 items-center justify-center rounded-full border-2"
              style={{ borderColor: palette.accent, backgroundColor: palette.surface }}
            >
              <CocoThemeEmblem
                themeId={preset.id}
                color={palette.accent}
                accentColor={palette.messageAction}
                className="size-9"
              />
            </div>
          )}
          <div>
            <div className="text-xl font-bold tracking-tight">{boot.pilotName}</div>
            <div className="mt-0.5 text-xs" style={{ color: palette.textMuted }}>
              {boot.pilotTitle}
            </div>
          </div>
        </div>

        {/* Character-unique interactive control stage */}
        <CocoInteractiveBootStage
          preset={preset}
          soundEnabled={voiceOn}
          onUnlocked={() => {
            setUnlocked(true)
            if (voiceOn) {
              audioRef.current?.playSynthCue(boot.voice.synthPreset, 3)
            }
          }}
        />

        {/* Subtitle & action */}
        <div className="text-center text-xs" style={{ color: palette.textMuted }}>
          {unlocked ? boot.cues[5].zh : boot.cues[1].zh}
        </div>

        <Button
          type="button"
          size="lg"
          variant={unlocked ? 'default' : 'outline'}
          onClick={closeBoot}
        >
          {unlocked ? boot.confirmButtonLabel : '无需互动 · 立即进入工作台'}
        </Button>
      </div>
    </div>
  )
}
