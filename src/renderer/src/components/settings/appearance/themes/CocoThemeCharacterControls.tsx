import { useRef } from 'react'
import { ImagePlus, Music2, Play, RotateCcw, Sparkles, UserCircle2, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  clearCocoThemeCustomAssets,
  requestCocoBootReplay,
  writeCocoBootMode,
  writeCocoThemeCustomAssets,
  writeCocoThemeFxSettings,
  type CocoBootMode,
  type CocoThemeCustomAssets,
  type CocoThemeFxSettings,
  type CocoThemePreset
} from './coco-theme-presets'

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

type CharacterControlsProps = {
  activePreset: CocoThemePreset
  fx: CocoThemeFxSettings
  bootMode: CocoBootMode
  customAssets: CocoThemeCustomAssets
  onRefresh: () => void
}

function readFileAsDataUrl(file: File, onLoaded: (dataUrl: string) => void): void {
  if (file.size > MAX_UPLOAD_BYTES) {
    toast.error('文件过大，请选择 2MB 以内的图片或音频文件')
    return
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      onLoaded(reader.result)
    }
  }
  reader.readAsDataURL(file)
}

export function CocoThemeCharacterControls({
  activePreset,
  fx,
  bootMode,
  customAssets,
  onRefresh
}: CharacterControlsProps): React.JSX.Element {
  const artworkInputRef = useRef<HTMLInputElement | null>(null)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)
  const audioInputRef = useRef<HTMLInputElement | null>(null)

  const patchFx = (patch: Partial<CocoThemeFxSettings>): void => {
    writeCocoThemeFxSettings(patch)
    onRefresh()
  }

  const handleAssetUpload = (
    field: keyof CocoThemeCustomAssets,
    label: string,
    file: File | undefined
  ): void => {
    if (!file) {
      return
    }
    readFileAsDataUrl(file, (dataUrl) => {
      writeCocoThemeCustomAssets(activePreset.id, { [field]: dataUrl })
      onRefresh()
      toast.success(`已为「${activePreset.label}」应用自定义${label}`)
    })
  }

  const handleResetAssets = (): void => {
    clearCocoThemeCustomAssets(activePreset.id)
    onRefresh()
    toast.success(`已恢复「${activePreset.label}」默认配置`)
  }

  const hasCustomAssets = Boolean(
    customAssets.artworkDataUrl || customAssets.avatarDataUrl || customAssets.audioDataUrl
  )

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-foreground">
            当前主题交互开屏与音效 · {activePreset.label}
          </div>
          <div className="text-xs text-muted-foreground">
            {activePreset.styleProfile.statusBadge} · {activePreset.boot.pilotTitle}
          </div>
        </div>
        <Button type="button" size="sm" onClick={requestCocoBootReplay}>
          <Play className="size-3.5" />
          立即体验交互式开机台
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={fx.showArtwork ? 'default' : 'outline'}
          size="xs"
          onClick={() => patchFx({ showArtwork: !fx.showArtwork })}
        >
          <Sparkles className="size-3" />
          深色主题底层背景：{fx.showArtwork ? '开' : '关'}
        </Button>
        <Button
          type="button"
          variant={fx.showMechaChrome ? 'default' : 'outline'}
          size="xs"
          onClick={() => patchFx({ showMechaChrome: !fx.showMechaChrome })}
        >
          顶栏光束与角标：{fx.showMechaChrome ? '开' : '关'}
        </Button>
        <Button
          type="button"
          variant={fx.voiceEnabled ? 'default' : 'outline'}
          size="xs"
          onClick={() => patchFx({ voiceEnabled: !fx.voiceEnabled })}
        >
          <Volume2 className="size-3" />
          开机音效与语音：{fx.voiceEnabled ? '开' : '关'}
        </Button>
        <Button
          type="button"
          variant={fx.uiSfxEnabled ? 'default' : 'outline'}
          size="xs"
          onClick={() => patchFx({ uiSfxEnabled: !fx.uiSfxEnabled })}
        >
          <Volume2 className="size-3" />
          ASMR 触感微音效：{fx.uiSfxEnabled ? '开' : '关'}
        </Button>
        <Button
          type="button"
          variant={fx.clickSparkEnabled ? 'default' : 'outline'}
          size="xs"
          onClick={() => patchFx({ clickSparkEnabled: !fx.clickSparkEnabled })}
        >
          <Sparkles className="size-3" />
          全局点击光尘：{fx.clickSparkEnabled ? '开' : '关'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 border-t border-border/60 pt-2.5 md:grid-cols-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>开机频率：</span>
          {(
            [
              ['first-run', '新主题首次（推荐）'],
              ['always', '每次启动'],
              ['off', '仅手动预览']
            ] as const
          ).map(([val, label]) => (
            <Button
              key={val}
              type="button"
              size="xs"
              variant={bootMode === val ? 'default' : 'outline'}
              onClick={() => {
                writeCocoBootMode(val)
                onRefresh()
              }}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>退场动效：</span>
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
              onClick={() => patchFx({ bootExitFx: val })}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
        <span className="text-xs text-muted-foreground">本机私人替换（可选）：</span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => artworkInputRef.current?.click()}
        >
          <ImagePlus className="size-3" />
          {customAssets.artworkDataUrl ? '更换背景图' : '自定义背景图'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => avatarInputRef.current?.click()}
        >
          <UserCircle2 className="size-3" />
          {customAssets.avatarDataUrl ? '更换头像' : '自定义头像'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => audioInputRef.current?.click()}
        >
          <Music2 className="size-3" />
          {customAssets.audioDataUrl ? '更换开机音频' : '自定义音频'}
        </Button>
        {hasCustomAssets ? (
          <Button type="button" variant="ghost-muted" size="xs" onClick={handleResetAssets}>
            <RotateCcw className="size-3" />
            恢复默认
          </Button>
        ) : null}

        <input
          ref={artworkInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleAssetUpload('artworkDataUrl', '背景图', e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleAssetUpload('avatarDataUrl', '头像', e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            handleAssetUpload('audioDataUrl', '开机音频', e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
