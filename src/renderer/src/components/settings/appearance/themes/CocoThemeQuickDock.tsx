import { useCallback, useEffect, useState } from 'react'
import { Play, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  COCO_THEME_CHANGED_EVENT,
  COCO_THEME_PRESETS,
  findCocoThemePreset,
  getActiveCocoThemePreset,
  readCocoThemeFxSettings,
  requestCocoBootReplay,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId,
  type CocoThemeId
} from './coco-theme-presets'
import { playCocoUiSfx } from './coco-boot-audio'
import { CocoThemeEmblem } from './CocoThemeEmblem'

export function CocoThemeQuickDock(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [preset, setPreset] = useState(getActiveCocoThemePreset)
  const [fx, setFx] = useState(readCocoThemeFxSettings)

  const sync = useCallback((): void => {
    setPreset(getActiveCocoThemePreset())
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

  const palette = preset.palette

  const handleSelectTheme = (id: CocoThemeId): void => {
    const nextPreset = findCocoThemePreset(id)
    writeStoredCocoThemeId(id)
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
          className="mb-2 w-80 rounded-2xl border p-3.5 shadow-2xl"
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
              <span className="text-xs font-semibold">Coco 主题控制台</span>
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

          <div className="mb-3 grid grid-cols-2 gap-1.5">
            {COCO_THEME_PRESETS.map((item) => {
              const active = item.id === preset.id
              const p = item.palette
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTheme(item.id)}
                  className="flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] font-medium transition-colors"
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

          <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
            <Button
              type="button"
              size="xs"
              variant={fx.uiSfxEnabled ? 'default' : 'outline'}
              onClick={() => {
                writeCocoThemeFxSettings({ uiSfxEnabled: !fx.uiSfxEnabled })
                sync()
              }}
            >
              {fx.uiSfxEnabled ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}
              交互音：{fx.uiSfxEnabled ? '开' : '关'}
            </Button>
            <Button
              type="button"
              size="xs"
              onClick={() => {
                setOpen(false)
                requestCocoBootReplay()
              }}
            >
              <Play className="size-3" />
              体验交互开屏
            </Button>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Coco 主题实时控制台 (Alt+Shift+R)"
        aria-label="打开 Coco 主题实时控制台"
        className="flex size-9 items-center justify-center rounded-xl border shadow-lg transition-transform hover:scale-105"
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
