import { Button } from '@/components/ui/button'
import { CocoThemeEmblem } from './CocoThemeEmblem'
import type { CocoThemePaletteColors, CocoThemePreset } from './coco-theme-types'

const TERMINAL_MODULES = ['AGT', 'MCP', 'GIT', 'CTX', 'BOT'] as const

type TerminalBootViewProps = {
  preset: CocoThemePreset
  palette: CocoThemePaletteColors
  cueIndex: number
  readyToEnter: boolean
  onEnter: () => void
}

export function CocoTerminalBootView({
  preset,
  palette,
  cueIndex,
  readyToEnter,
  onEnter
}: TerminalBootViewProps): React.JSX.Element {
  const boot = preset.boot
  const currentCue = boot.cues[cueIndex] ?? boot.cues[0]
  const authorized = cueIndex >= 2

  return (
    <div
      className="relative z-10 flex w-full max-w-2xl flex-col gap-5 rounded-2xl border p-8 shadow-2xl"
      style={{
        backgroundColor: palette.surface,
        borderColor: palette.border
      }}
    >
      {/* Top terminal status strip */}
      <div
        className="flex items-center justify-between border-b pb-3 font-mono text-xs tracking-widest"
        style={{ borderColor: palette.border, color: palette.textMuted }}
      >
        <span>{boot.systemTag}</span>
        <span style={{ color: authorized ? boot.ringColor : palette.textMuted }}>
          {authorized ? 'PERMISSION AUTHORIZED' : 'REQUESTING ACCESS...'}
        </span>
      </div>

      {/* Main terminal center: rotating emblem + decode readout */}
      <div className="flex flex-col items-center gap-6 py-2 sm:flex-row">
        <div
          className="relative flex size-32 shrink-0 items-center justify-center rounded-2xl border"
          style={{
            borderColor: palette.border,
            backgroundColor: palette.accentSurface
          }}
        >
          <div className="coco-spin-slow">
            <CocoThemeEmblem
              themeId={preset.id}
              color={palette.accent}
              accentColor={palette.messageAction}
              className="size-16"
            />
          </div>
          <span
            className="absolute right-2 bottom-1.5 font-mono text-[10px] font-bold"
            style={{ color: palette.textMuted }}
          >
            {preset.codeName}
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
          <div className="font-mono text-xs tracking-[0.22em]" style={{ color: boot.ringColor }}>
            WELCOME TO COCO // INTERNAL TERMINAL
          </div>
          <h2 className="text-2xl font-bold tracking-wide">{boot.pilotName}</h2>
          <p className="text-xs tracking-wider" style={{ color: palette.textMuted }}>
            {boot.pilotTitle}
          </p>

          <div
            className="rounded-lg border px-3.5 py-2.5 font-mono text-xs"
            style={{
              backgroundColor: palette.canvas,
              borderColor: palette.border
            }}
          >
            <div style={{ color: palette.textMuted }}>{`> ${currentCue.ja}`}</div>
            <div className="mt-1 font-sans text-sm font-semibold">{currentCue.zh}</div>
          </div>
        </div>
      </div>

      {/* Module matrix */}
      <div className="grid grid-cols-5 gap-2">
        {TERMINAL_MODULES.map((mod, idx) => {
          const online = cueIndex >= idx
          return (
            <div
              key={mod}
              className="flex items-center justify-between rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors"
              style={{
                borderColor: online ? boot.ringColor : palette.border,
                backgroundColor: online ? palette.accentSurface : 'transparent',
                color: online ? palette.text : palette.textMuted
              }}
            >
              <span>{mod}</span>
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: online ? boot.ringColor : palette.border }}
              />
            </div>
          )
        })}
      </div>

      <div className="flex justify-end pt-1">
        <Button
          type="button"
          size="lg"
          onClick={onEnter}
          className="min-w-[210px]"
          style={{ backgroundColor: boot.ringColor, color: '#ffffff' }}
        >
          {readyToEnter ? boot.confirmButtonLabel : '立即进入工作台'}
        </Button>
      </div>
    </div>
  )
}
