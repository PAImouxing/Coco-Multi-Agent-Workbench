import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, Film, ImagePlus, Play, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  clearCocoBootVideo,
  loadCocoBootVideoBlob,
  saveCocoBootVideo
} from './coco-boot-video-store'
import {
  COCO_THEME_CHANGED_EVENT,
  COCO_THEME_PRESETS,
  findCocoThemePreset,
  getActiveCocoThemePreset,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  requestCocoBootReplay,
  writeCocoThemeCustomAssets,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId,
  type CocoThemeId
} from './coco-theme-presets'
import { playCocoTactileSfx } from './coco-tactile-sfx'
import { CocoThemeEmblem } from './CocoThemeEmblem'

export function CocoThemeQuickDock(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [preset, setPreset] = useState(getActiveCocoThemePreset)
  const [fx, setFx] = useState(readCocoThemeFxSettings)
  const [hasCustomVideo, setHasCustomVideo] = useState(false)
  const [hasCustomArtwork, setHasCustomArtwork] = useState(() =>
    Boolean(readCocoThemeCustomAssets(getActiveCocoThemePreset().id).artworkDataUrl)
  )
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  const artworkInputRef = useRef<HTMLInputElement | null>(null)

  const sync = useCallback((): void => {
    const activePreset = getActiveCocoThemePreset()
    setPreset(activePreset)
    setFx(readCocoThemeFxSettings())
    setHasCustomArtwork(Boolean(readCocoThemeCustomAssets(activePreset.id).artworkDataUrl))
    void loadCocoBootVideoBlob(activePreset.id).then((blob) => {
      setHasCustomVideo(blob !== null)
    })
  }, [])

  useEffect(() => {
    void loadCocoBootVideoBlob(preset.id).then((blob) => {
      setHasCustomVideo(blob !== null)
    })
  }, [preset.id])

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
      playCocoTactileSfx(id, 'switch')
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

          <div className="mb-2.5 space-y-2 border-t border-border/50 pt-2.5">
            <label className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">背景线稿浓度</span>
              <span className="font-mono text-[10px] tabular-nums">{fx.artworkOpacity}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={80}
              step={2}
              value={fx.artworkOpacity}
              onChange={(e) => {
                writeCocoThemeFxSettings({ artworkOpacity: Number(e.target.value) })
                sync()
              }}
              aria-label="背景线稿浓度"
              className="h-1.5 w-full cursor-pointer accent-primary"
            />
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <Button
                type="button"
                size="xs"
                variant={fx.showArtwork ? 'outline' : 'default'}
                onClick={() => {
                  writeCocoThemeFxSettings({ showArtwork: !fx.showArtwork })
                  sync()
                }}
              >
                {fx.showArtwork ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                {fx.showArtwork ? '专注隐背景' : '已开启专注'}
              </Button>
              <input
                ref={artworkInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (!file || file.size > 4 * 1024 * 1024) {
                    e.target.value = ''
                    return
                  }
                  const reader = new FileReader()
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      writeCocoThemeCustomAssets(preset.id, { artworkDataUrl: reader.result })
                      sync()
                    }
                  }
                  reader.readAsDataURL(file)
                  e.target.value = ''
                }}
              />
              {hasCustomArtwork ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    writeCocoThemeCustomAssets(preset.id, { artworkDataUrl: undefined })
                    sync()
                  }}
                >
                  <Trash2 className="size-3" />
                  清除壁纸
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => artworkInputRef.current?.click()}
                >
                  <ImagePlus className="size-3" />
                  导入壁纸
                </Button>
              )}
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (!file) {
                    return
                  }
                  void saveCocoBootVideo(preset.id, file).then((ok) => {
                    if (ok) {
                      setHasCustomVideo(true)
                    }
                  })
                  e.target.value = ''
                }}
              />
              {hasCustomVideo ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    void clearCocoBootVideo(preset.id).then(() => setHasCustomVideo(false))
                  }}
                >
                  <Trash2 className="size-3" />
                  清除片头视频
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => videoInputRef.current?.click()}
                >
                  <Film className="size-3" />
                  导入视频片头
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/50 pt-2.5">
            <Button
              type="button"
              size="xs"
              variant={fx.clickSparkEnabled ? 'default' : 'outline'}
              onClick={() => {
                writeCocoThemeFxSettings({ clickSparkEnabled: !fx.clickSparkEnabled })
                sync()
              }}
            >
              点击光尘：{fx.clickSparkEnabled ? '开' : '关'}
            </Button>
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
              触感音：{fx.uiSfxEnabled ? '开' : '关'}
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
              开屏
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
