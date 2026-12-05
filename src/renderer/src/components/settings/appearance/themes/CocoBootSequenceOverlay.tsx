import { useCallback, useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import {
  COCO_BOOT_REPLAY_EVENT,
  getActiveCocoThemeMode,
  getActiveCocoThemePreset,
  hasCocoBootSequencePlayed,
  markCocoBootSequencePlayed,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  shouldRunCocoBootSequence,
  writeCocoThemeFxSettings,
  type CocoBootExitFx,
  type CocoBootStyle,
  type CocoThemeAppearance,
  type CocoThemeCustomAssets,
  type CocoThemePreset
} from './coco-theme-presets'
import { CocoBootAudioController } from './coco-boot-audio'
import { CocoThemeEmblem } from './CocoThemeEmblem'
import { CocoTerminalBootView } from './CocoTerminalBootView'

type ActiveBootState = {
  preset: CocoThemePreset
  mode: CocoThemeAppearance
  assets: CocoThemeCustomAssets
  bootStyle: CocoBootStyle
  exitFx: CocoBootExitFx
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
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
      mode: getActiveCocoThemeMode(),
      assets: readCocoThemeCustomAssets(preset.id),
      bootStyle: fx.bootStyle,
      exitFx: fx.bootExitFx
    }
  })
  const [cueIndex, setCueIndex] = useState(0)
  const [readyToEnter, setReadyToEnter] = useState(false)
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
    }, 430)
  }, [exiting])

  const startBoot = useCallback((): void => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current)
      exitTimerRef.current = null
    }
    const preset = getActiveCocoThemePreset()
    const fx = readCocoThemeFxSettings()
    setCueIndex(0)
    setReadyToEnter(false)
    setExiting(false)
    setVoiceOn(fx.voiceEnabled)
    setBootState({
      preset,
      mode: getActiveCocoThemeMode(),
      assets: readCocoThemeCustomAssets(preset.id),
      bootStyle: fx.bootStyle,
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
      if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
        event.preventDefault()
        closeBoot()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bootState, closeBoot])

  // Event-driven sequential playback: waits for each spoken cue to finish cleanly before advancing.
  useEffect(() => {
    if (!bootState) {
      return
    }
    let cancelled = false
    const controller = new CocoBootAudioController()
    audioRef.current = controller
    const cues = bootState.preset.boot.cues
    const useCustomAudio = Boolean(voiceOn && bootState.assets.audioDataUrl)
    if (useCustomAudio && bootState.assets.audioDataUrl) {
      controller.playCustomAudio(bootState.assets.audioDataUrl)
    }

    const runSequence = async (): Promise<void> => {
      const silentStepMs = bootState.bootStyle === 'terminal' ? 780 : 1850
      for (let idx = 0; idx < cues.length; idx += 1) {
        if (cancelled) {
          return
        }
        setCueIndex(idx)
        if (voiceOn) {
          controller.playSynthCue(bootState.preset.boot.voice.synthPreset, idx)
          if (!useCustomAudio) {
            await controller.speakCueAndWait(bootState.preset.boot, cues[idx])
            if (cancelled) {
              return
            }
            await waitMs(420)
          } else {
            await waitMs(2200)
          }
        } else {
          await waitMs(silentStepMs)
        }
      }
      if (!cancelled) {
        setReadyToEnter(true)
      }
    }

    void runSequence()

    return () => {
      cancelled = true
      controller.stopAll()
      audioRef.current = null
    }
  }, [bootState, voiceOn])

  if (!bootState) {
    return null
  }

  const { preset, mode, assets, bootStyle, exitFx } = bootState
  const palette = preset.previews[mode]
  const boot = preset.boot
  const currentCue = boot.cues[cueIndex] ?? boot.cues[0]
  const progressRatio = (cueIndex + 1) / boot.cues.length
  const syncPercentDisplay = readyToEnter
    ? boot.targetSyncLabel
    : `${(boot.targetSyncPercent * progressRatio).toFixed(1)}%`
  const ringRadius = 62
  const ringCircumference = 2 * Math.PI * ringRadius
  const ringDashOffset = ringCircumference * (1 - progressRatio)

  const handleToggleVoice = (): void => {
    const next = !voiceOn
    setVoiceOn(next)
    writeCocoThemeFxSettings({ voiceEnabled: next })
    if (!next) {
      audioRef.current?.stopAll()
    }
  }

  const exitClass = exiting ? `coco-boot-exit-${exitFx}` : ''

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-center justify-center overflow-hidden p-6 backdrop-blur-md',
        exitClass
      )}
      style={{
        backgroundColor: palette.canvas,
        color: palette.text
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${preset.label} 开机同步仪式`}
    >
      {/* Blast doors overlay for 'doors' exit animation */}
      {exitFx === 'doors' ? (
        <>
          <div
            className="coco-boot-door-left pointer-events-none absolute inset-y-0 left-0 w-1/2 border-r transition-transform duration-400"
            style={{ backgroundColor: palette.canvas, borderColor: palette.border }}
          />
          <div
            className="coco-boot-door-right pointer-events-none absolute inset-y-0 right-0 w-1/2 border-l transition-transform duration-400"
            style={{ backgroundColor: palette.canvas, borderColor: palette.border }}
          />
        </>
      ) : null}

      {/* Energy / LCL liquid rising background */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 transition-all duration-700"
        style={{
          height: `${Math.round(progressRatio * 34)}%`,
          background: `linear-gradient(180deg, transparent 0%, ${boot.liquidGlow} 100%)`
        }}
      />

      {/* Moving scanline */}
      <div
        className="coco-boot-scanline pointer-events-none absolute inset-x-0 top-0 h-16 opacity-30"
        style={{
          background: `linear-gradient(180deg, transparent 0%, ${palette.scanGlow} 50%, transparent 100%)`
        }}
      />

      {/* Top right quick controls */}
      <div className="absolute top-11 right-5 z-20 flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleToggleVoice}>
          {voiceOn ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
          {voiceOn ? '语音已开' : '已静音'}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={closeBoot}>
          <X className="size-3.5" />
          跳过 (Esc)
        </Button>
      </div>

      {bootStyle === 'terminal' ? (
        <CocoTerminalBootView
          preset={preset}
          palette={palette}
          cueIndex={cueIndex}
          readyToEnter={readyToEnter}
          onEnter={closeBoot}
        />
      ) : (
        <div
          className="relative z-10 flex w-full max-w-lg flex-col items-center rounded-2xl border p-7 shadow-xl"
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.border
          }}
        >
          <div
            className="mb-4 flex w-full items-center justify-between border-b pb-3 font-mono text-xs tracking-widest"
            style={{ borderColor: palette.border, color: palette.textMuted }}
          >
            <span>{boot.systemTag}</span>
            <span className="coco-boot-pulse" style={{ color: boot.ringColor }}>
              {readyToEnter ? 'SYNC LOCKED' : 'SYNCHRONIZING'}
            </span>
          </div>

          <div className="relative my-2 flex size-40 items-center justify-center">
            <svg className="size-full -rotate-90" viewBox="0 0 144 144">
              <circle
                cx="72"
                cy="72"
                r={ringRadius}
                stroke={palette.border}
                strokeWidth="6"
                fill="none"
              />
              <circle
                cx="72"
                cy="72"
                r={ringRadius}
                stroke={boot.ringColor}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                fill="none"
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              {assets.avatarDataUrl ? (
                <img
                  src={assets.avatarDataUrl}
                  alt={boot.pilotName}
                  className="mb-1 size-12 rounded-full border object-cover"
                  style={{ borderColor: boot.ringColor }}
                />
              ) : (
                <CocoThemeEmblem
                  themeId={preset.id}
                  color={palette.accent}
                  accentColor={palette.messageAction}
                  className="mb-1 size-9"
                />
              )}
              <span className="font-mono text-lg font-bold" style={{ color: boot.ringColor }}>
                {syncPercentDisplay}
              </span>
            </div>
          </div>

          <h2 className="mt-2 text-lg font-semibold tracking-wide">{boot.pilotName}</h2>
          <p className="mt-0.5 text-xs tracking-wider" style={{ color: palette.textMuted }}>
            {boot.pilotTitle}
          </p>

          <div
            className="mt-5 w-full rounded-xl border px-4 py-3 text-center"
            style={{
              backgroundColor: palette.accentSurface,
              borderColor: palette.border
            }}
          >
            <div className="text-xs font-medium tracking-wide" style={{ color: palette.textMuted }}>
              {currentCue.ja}
            </div>
            <div className="mt-1 text-sm font-semibold">{currentCue.zh}</div>
          </div>

          <div className="mt-4 flex items-center gap-1.5">
            {boot.cues.map((cue, idx) => (
              <span
                key={cue.zh}
                className="h-1.5 rounded-full transition-all duration-300"
                style={{
                  width: idx === cueIndex ? '22px' : '8px',
                  backgroundColor: idx <= cueIndex ? boot.ringColor : palette.border
                }}
              />
            ))}
          </div>

          <div className="mt-6 flex w-full items-center justify-center gap-3">
            <Button
              type="button"
              size="lg"
              onClick={closeBoot}
              className="min-w-[220px]"
              style={{ backgroundColor: boot.ringColor, color: '#ffffff' }}
            >
              {readyToEnter ? boot.confirmButtonLabel : '立即进入工作台'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
