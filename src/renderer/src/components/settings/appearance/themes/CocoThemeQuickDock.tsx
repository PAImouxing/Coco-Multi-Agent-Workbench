import { useCallback, useEffect, useState } from 'react'
import { Play, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  COCO_THEME_CHANGED_EVENT,
  COCO_THEME_PRESETS,
  findCocoThemePreset,
  getActiveCocoThemeMode,
  getActiveCocoThemePreset,
  readCocoThemeFxSettings,
  requestCocoBootReplay,
  writeCocoThemeFxSettings,
  writeStoredCocoThemePreset,
  type CocoThemeId
} from './coco-theme-presets'
import { playCocoUiSfx } from './coco-boot-audio'
import { CocoThemeEmblem } from './CocoThemeEmblem'

export function CocoThemeQuickDock(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [preset, setPreset] = useState(getActiveCocoThemePreset)
  const [mode, setMode] = useState(getActiveCocoThemeMode)
  const [fx, setFx] = useState(readCocoThemeFxSettings)

  const sync = useCallback((): void => {
    setPreset(getActiveCocoThemePreset())
    setMode(getActiveCocoThemeMode())
    setFx(readCocoThemeFxSettings())
  }, [])

  useEffect(() => {
    window.addEventListener(COCO_THEME_CHANGED_EVENT, sync)
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener(COCO_THEME_CHANGED_EVENT, sync)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [sync])

  const palette = preset.previews[mode]

  const handleSelectTheme = (id: CocoThemeId): void => {
    const nextPreset = findCocoThemePreset(id)
    writeStoredCocoThemePreset(mode, id)
    writeCocoThemeFxSettings({
      bootStyle: nextPreset.styleProfile.defaultBootStyle,
      bootExitFx: nextPreset.styleProfile.defaultExitFx,
      resumeFx: nextPreset.styleProfile.defaultResumeFx
    })
    if (readCocoThemeFxSettings().uiSfxEnabled) {
      playCocoUiSfx(id, 'select')
    }
    sync()
  }

  return (
    <div className="fixed right-3 bottom-8 z-40">
      {open ? (
        <div
          className="mb-2 w-80 rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl"
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.border,
            color: palette.text
          }}
        >
          <div className="mb-2.5 flex items-center justify-between border-b border-border/60 pb-2">
            <div className="flex items-center gap-2">
              <CocoThemeEmblem
                themeId={preset.id}
                color={palette.accent}
                accentColor={palette.messageAction}
                className="size-4"
              />
              <span className="text-xs font-semibold">Coco 实时主题控制台</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭主题控制台"
              className="rounded p-1 text-muted-foreground hover:bg-accent"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {/* 12 theme quick chips */}
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {COCO_THEME_PRESETS.map((item) => {
              const active = item.id === preset.id
              const p = item.previews[mode]
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTheme(item.id)}
                  className="flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors"
                  style={{
                    borderColor: active ? p.accent : palette.border,
                    backgroundColor: active ? p.accentSurface : 'transparent'
                  }}
                >
                  <CocoThemeEmblem
                    themeId={item.id}
                    color={p.accent}
                    accentColor={p.messageAction}
                    className="size-3.5 shrink-0"
                  />
                  <span className="truncate">{item.label.split(' · ')[0]}</span>
                </button>
              )
            })}
          </div>

          {/* Boot style & pattern quick switches */}
          <div className="space-y-2 border-t border-border/50 pt-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-muted-foreground">开屏</span>
              <div className="flex gap-1">
                {(
                  [
                    ['sync', '同步'],
                    ['terminal', '终端']
                  ] as const
                ).map(([val, label]) => (
                  <Button
                    key={val}
                    type="button"
                    size="xs"
                    variant={fx.bootStyle === val ? 'default' : 'outline'}
                    onClick={() => {
                      writeCocoThemeFxSettings({ bootStyle: val })
                      sync()
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1">
              <span className="text-muted-foreground">退场</span>
              <div className="flex gap-1">
                {(
                  [
                    ['doors', '舱门'],
                    ['decode', '消散'],
                    ['glitch', '故障'],
                    ['iris', '光圈']
                  ] as const
                ).map(([val, label]) => (
                  <Button
                    key={val}
                    type="button"
                    size="xs"
                    variant={fx.bootExitFx === val ? 'default' : 'outline'}
                    onClick={() => {
                      writeCocoThemeFxSettings({ bootExitFx: val })
                      sync()
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1">
              <span className="text-muted-foreground">图纸</span>
              <div className="flex gap-1">
                {(
                  [
                    ['grid', '网格'],
                    ['diagonal', '斜纹'],
                    ['horizon', '标尺'],
                    ['plain', '素净']
                  ] as const
                ).map(([val, label]) => (
                  <Button
                    key={val}
                    type="button"
                    size="xs"
                    variant={fx.backdropPattern === val ? 'default' : 'outline'}
                    onClick={() => {
                      writeCocoThemeFxSettings({ backdropPattern: val })
                      sync()
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <Button
                type="button"
                size="xs"
                className="w-full"
                onClick={() => {
                  setOpen(false)
                  requestCocoBootReplay()
                }}
              >
                <Play className="size-3" />
                预览「{preset.label}」开机仪式
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="实时主题控制台 (Alt+Shift+R)"
        aria-label="打开实时主题控制台"
        className="ml-auto flex size-9 items-center justify-center rounded-xl border shadow-md backdrop-blur-md transition-transform hover:scale-105"
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.accent
        }}
      >
        <CocoThemeEmblem
          themeId={preset.id}
          color={palette.accent}
          accentColor={palette.messageAction}
          className="size-5"
        />
      </button>
    </div>
  )
}
