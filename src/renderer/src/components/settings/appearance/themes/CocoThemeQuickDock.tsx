import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Eye,
  EyeOff,
  Film,
  FolderInput,
  ImagePlus,
  Music,
  Play,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  clearCocoThemeMedia,
  hasCocoThemeMedia,
  saveCocoThemeMedia
} from './coco-theme-media-store'
import {
  COCO_THEME_CHANGED_EVENT,
  COCO_THEME_PRESETS,
  findCocoThemePreset,
  getActiveCocoThemePreset,
  matchDesktopVideoToThemeId,
  readCocoThemeFxSettings,
  requestCocoBootReplay,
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
  const [hasBootVideo, setHasBootVideo] = useState(false)
  const [hasWallpaper, setHasWallpaper] = useState(false)
  const bootVideoInputRef = useRef<HTMLInputElement | null>(null)
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null)
  const batchInputRef = useRef<HTMLInputElement | null>(null)

  const sync = useCallback((): void => {
    const activePreset = getActiveCocoThemePreset()
    setPreset(activePreset)
    setFx(readCocoThemeFxSettings())
    void hasCocoThemeMedia(activePreset.id, 'bootVideo').then((status) => {
      setHasBootVideo(status.hasBootVideo)
      setHasWallpaper(status.hasWallpaper)
    })
  }, [])

  useEffect(() => {
    sync()
  }, [sync])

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

  const handleBatchImport = async (files: FileList | null): Promise<void> => {
    if (!files || files.length === 0) {
      return
    }
    let matchedCount = 0
    for (const file of Array.from(files)) {
      const targetId = matchDesktopVideoToThemeId(file.name)
      if (!targetId) {
        continue
      }
      const ok = await saveCocoThemeMedia(targetId, 'wallpaper', file, file.name)
      if (ok) {
        matchedCount++
      }
    }
    if (matchedCount > 0) {
      writeCocoThemeFxSettings({ singleVideoDualUse: true, showArtwork: true })
      window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
      toast.success(`已自动配对导入 ${matchedCount} 套主题动态壁纸`)
    } else {
      toast.error('未识别到匹配的主题文件名，请单独为当前主题导入')
    }
    sync()
  }

  const handleSlotUpload = (slot: 'wallpaper' | 'bootVideo', file?: File): void => {
    if (!file) {
      return
    }
    const label = slot === 'wallpaper' ? '动态壁纸' : '开机视频'
    void saveCocoThemeMedia(preset.id, slot, file, file.name).then((ok) => {
      if (ok) {
        window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
        toast.success(`已导入「${preset.label}」${label}`)
        sync()
      }
    })
  }

  const handleSlotClear = (slot: 'wallpaper' | 'bootVideo'): void => {
    void clearCocoThemeMedia(preset.id, slot).then(() => {
      window.dispatchEvent(new CustomEvent(COCO_THEME_CHANGED_EVENT))
      sync()
    })
  }

  const toggleFx = (
    key: 'showArtwork' | 'auroraRainEnabled' | 'bgmEnabled' | 'uiSfxEnabled'
  ): void => {
    writeCocoThemeFxSettings({ [key]: !fx[key] })
    sync()
  }

  return (
    <div className="fixed right-3 bottom-8 z-40">
      {open ? (
        <div className="coco-quickdock-panel mb-2 w-80 rounded-2xl border p-3.5 shadow-floating">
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
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setOpen(false)}
              aria-label="关闭主题控制台"
            >
              <X className="size-3.5" />
            </Button>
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
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-2xs font-medium transition-colors"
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
            <label className="flex items-center justify-between text-2xs">
              <span className="text-muted-foreground">动态壁纸亮度</span>
              <span className="font-mono text-3xs tabular-nums">{fx.artworkOpacity}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={100}
              step={2}
              value={fx.artworkOpacity}
              onChange={(e) => {
                writeCocoThemeFxSettings({ artworkOpacity: Number(e.target.value) })
                sync()
              }}
              aria-label="动态壁纸亮度"
              className="h-1.5 w-full cursor-pointer accent-primary"
            />
            <label className="flex items-center justify-between text-2xs">
              <span className="text-muted-foreground">面板磨砂通透度</span>
              <span className="font-mono text-3xs tabular-nums">{fx.glassBlur}px</span>
            </label>
            <input
              type="range"
              min={0}
              max={28}
              step={2}
              value={fx.glassBlur}
              onChange={(e) => {
                writeCocoThemeFxSettings({ glassBlur: Number(e.target.value) })
                sync()
              }}
              aria-label="面板磨砂通透度"
              className="h-1.5 w-full cursor-pointer accent-primary"
            />

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <input
                ref={batchInputRef}
                type="file"
                multiple
                accept="video/mp4,video/webm"
                className="hidden"
                onChange={(e) => {
                  void handleBatchImport(e.target.files)
                  e.target.value = ''
                }}
              />
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => batchInputRef.current?.click()}
              >
                <FolderInput className="size-3" />
                批量配对桌面视频
              </Button>

              <input
                ref={wallpaperInputRef}
                type="file"
                accept="video/mp4,video/webm,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  handleSlotUpload('wallpaper', e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              {hasWallpaper ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => handleSlotClear('wallpaper')}
                >
                  <Trash2 className="size-3" />
                  清除壁纸
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => wallpaperInputRef.current?.click()}
                >
                  <ImagePlus className="size-3" />
                  导入壁纸/视频
                </Button>
              )}

              <input
                ref={bootVideoInputRef}
                type="file"
                accept="video/mp4,video/webm"
                className="hidden"
                onChange={(e) => {
                  handleSlotUpload('bootVideo', e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              {hasBootVideo ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => handleSlotClear('bootVideo')}
                >
                  <Trash2 className="size-3" />
                  清除开机视频
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => bootVideoInputRef.current?.click()}
                >
                  <Film className="size-3" />
                  独立开机视频
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/50 pt-2.5">
            <Button
              type="button"
              size="xs"
              variant={fx.showArtwork ? 'outline' : 'default'}
              onClick={() => toggleFx('showArtwork')}
            >
              {fx.showArtwork ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
              {fx.showArtwork ? '隐背景' : '已专注'}
            </Button>
            <Button
              type="button"
              size="xs"
              variant={fx.auroraRainEnabled ? 'default' : 'outline'}
              onClick={() => toggleFx('auroraRainEnabled')}
            >
              <Sparkles className="size-3" />
              光雨
            </Button>
            <Button
              type="button"
              size="xs"
              variant={fx.bgmEnabled ? 'default' : 'outline'}
              onClick={() => toggleFx('bgmEnabled')}
              title={preset.styleProfile.bgmTitle}
            >
              {fx.bgmEnabled ? <Music className="size-3" /> : <VolumeX className="size-3" />}
              音乐
            </Button>
            <Button
              type="button"
              size="xs"
              variant={fx.uiSfxEnabled ? 'default' : 'outline'}
              onClick={() => toggleFx('uiSfxEnabled')}
            >
              {fx.uiSfxEnabled ? <Volume2 className="size-3" /> : <VolumeX className="size-3" />}
              音效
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

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => toggleFx('bgmEnabled')}
          title={
            fx.bgmEnabled
              ? `关闭背景音乐（当前：${preset.styleProfile.bgmTitle}）`
              : `开启背景音乐（${preset.styleProfile.bgmTitle}）`
          }
          aria-label={fx.bgmEnabled ? '关闭背景音乐' : '开启背景音乐'}
          data-coco-bgm-toggle={fx.bgmEnabled ? 'on' : 'off'}
          className="coco-quickdock-trigger flex size-9 cursor-pointer items-center justify-center rounded-xl border shadow-floating transition-transform hover:scale-105"
        >
          {fx.bgmEnabled ? (
            <Music className="size-4 text-primary" />
          ) : (
            <VolumeX className="size-4 text-muted-foreground" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          title="Coco 主题实时控制台 (Alt+Shift+R)"
          aria-label="打开 Coco 主题实时控制台"
          className="coco-quickdock-trigger flex size-9 cursor-pointer items-center justify-center rounded-xl border shadow-floating transition-transform hover:scale-105"
        >
          <CocoThemeEmblem
            themeId={preset.id}
            color={palette.accent}
            accentColor={palette.messageAction}
            className="size-5"
          />
        </button>
      </div>
    </div>
  )
}
