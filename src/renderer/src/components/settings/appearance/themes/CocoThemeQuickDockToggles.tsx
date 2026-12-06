import { Eye, EyeOff, Music, Play, Sparkles, Volume2, VolumeX, Waves } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CocoThemeFxSettings } from './coco-theme-types'

export type QuickDockFxKey =
  | 'showArtwork'
  | 'clickSparkEnabled'
  | 'auroraRainEnabled'
  | 'bgmEnabled'
  | 'uiSfxEnabled'

type CocoThemeQuickDockTogglesProps = {
  fx: CocoThemeFxSettings
  bgmTitle: string
  onToggleFx: (key: QuickDockFxKey) => void
  onReplayBoot: () => void
}

export function CocoThemeQuickDockToggles({
  fx,
  bgmTitle,
  onToggleFx,
  onReplayBoot
}: CocoThemeQuickDockTogglesProps): React.JSX.Element {
  const items: readonly {
    key: QuickDockFxKey
    label: string
    active: boolean
    icon: typeof Eye
    title?: string
  }[] = [
    {
      key: 'showArtwork',
      label: fx.showArtwork ? '隐背景' : '已专注',
      active: !fx.showArtwork,
      icon: fx.showArtwork ? Eye : EyeOff
    },
    { key: 'clickSparkEnabled', label: '水波纹', active: fx.clickSparkEnabled, icon: Waves },
    { key: 'auroraRainEnabled', label: '光雨', active: fx.auroraRainEnabled, icon: Sparkles },
    {
      key: 'bgmEnabled',
      label: '音乐',
      active: fx.bgmEnabled,
      icon: fx.bgmEnabled ? Music : VolumeX,
      title: bgmTitle
    },
    {
      key: 'uiSfxEnabled',
      label: '音效',
      active: fx.uiSfxEnabled,
      icon: fx.uiSfxEnabled ? Volume2 : VolumeX
    }
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/50 pt-2.5">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <Button
            key={item.key}
            type="button"
            size="xs"
            variant={item.active ? 'default' : 'outline'}
            onClick={() => onToggleFx(item.key)}
            title={item.title}
          >
            <Icon className="size-3" />
            {item.label}
          </Button>
        )
      })}
      <Button type="button" size="xs" onClick={onReplayBoot}>
        <Play className="size-3" />
        开屏
      </Button>
    </div>
  )
}
