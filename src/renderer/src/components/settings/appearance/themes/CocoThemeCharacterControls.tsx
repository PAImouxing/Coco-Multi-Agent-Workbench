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

  const handleToggleFx = (key: keyof CocoThemeFxSettings): void => {
    writeCocoThemeFxSettings({ [key]: !fx[key] })
    onRefresh()
  }

  const handleBootMode = (mode: CocoBootMode): void => {
    writeCocoBootMode(mode)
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
    toast.success(`已恢复「${activePreset.label}」默认线稿与语音`)
  }

  const hasCustomAssets = Boolean(
    customAssets.artworkDataUrl || customAssets.avatarDataUrl || customAssets.audioDataUrl
  )

  return (
    <div className="space-y-3 rounded-xl border border-border/60 bg-card/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium text-foreground">
            当前角色视觉与开机仪式 · {activePreset.label}
          </div>
          <div className="text-xs text-muted-foreground">
            {activePreset.boot.systemTag} · 同步目标 {activePreset.boot.targetSyncLabel}
          </div>
        </div>
        <Button type="button" size="sm" onClick={requestCocoBootReplay}>
          <Play className="size-3.5" />
          立即预览开机仪式
        </Button>
      </div>

      {/* Visual & voice toggles */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={fx.showArtwork ? 'default' : 'outline'}
          size="xs"
          onClick={() => handleToggleFx('showArtwork')}
        >
          <Sparkles className="size-3" />
          角色线稿暗纹：{fx.showArtwork ? '开' : '关'}
        </Button>
        <Button
          type="button"
          variant={fx.showMechaChrome ? 'default' : 'outline'}
          size="xs"
          onClick={() => handleToggleFx('showMechaChrome')}
        >
          机能斜纹与渐变：{fx.showMechaChrome ? '开' : '关'}
        </Button>
        <Button
          type="button"
          variant={fx.voiceEnabled ? 'default' : 'outline'}
          size="xs"
          onClick={() => handleToggleFx('voiceEnabled')}
        >
          <Volume2 className="size-3" />
          开机语音与音效：{fx.voiceEnabled ? '开' : '关'}
        </Button>
      </div>

      {/* Boot frequency selector */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-muted-foreground">
        <span>开机仪式触发：</span>
        {(
          [
            ['always', '每次启动'],
            ['first-run', '每个角色仅首次'],
            ['off', '仅手动预览']
          ] as const
        ).map(([mode, text]) => (
          <Button
            key={mode}
            type="button"
            variant={bootMode === mode ? 'default' : 'outline'}
            size="xs"
            onClick={() => handleBootMode(mode)}
          >
            {text}
          </Button>
        ))}
      </div>

      {/* Per-character custom local assets */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-2.5">
        <span className="text-xs text-muted-foreground">本机私人素材（仅当前角色生效）：</span>
        <input
          ref={artworkInputRef}
          type="file"
          accept="image/png,image/webp,image/jpeg,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            handleAssetUpload('artworkDataUrl', '背景线稿', e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/png,image/webp,image/jpeg"
          className="hidden"
          onChange={(e) => {
            handleAssetUpload('avatarDataUrl', '驾驶员头像', e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/wav,audio/mpeg,audio/ogg,audio/mp4"
          className="hidden"
          onChange={(e) => {
            handleAssetUpload('audioDataUrl', '开机语音', e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => artworkInputRef.current?.click()}
        >
          <ImagePlus className="size-3" />
          {customAssets.artworkDataUrl ? '更换线稿图' : '导入线稿图'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => avatarInputRef.current?.click()}
        >
          <UserCircle2 className="size-3" />
          {customAssets.avatarDataUrl ? '更换头像' : '导入头像'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => audioInputRef.current?.click()}
        >
          <Music2 className="size-3" />
          {customAssets.audioDataUrl ? '更换语音' : '导入语音'}
        </Button>
        {hasCustomAssets ? (
          <Button type="button" variant="ghost-muted" size="xs" onClick={handleResetAssets}>
            <RotateCcw className="size-3" />
            恢复默认
          </Button>
        ) : null}
      </div>
    </div>
  )
}
