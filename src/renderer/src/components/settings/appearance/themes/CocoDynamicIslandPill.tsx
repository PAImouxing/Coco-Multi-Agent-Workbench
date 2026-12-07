import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Music, Palette, Sparkles, VolumeX, X } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import {
  COCO_THEME_CHANGED_EVENT,
  COCO_THEME_PRESETS,
  findCocoThemePreset,
  getActiveCocoThemePreset,
  readCocoThemeFxSettings,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId,
  type CocoThemeId
} from './coco-theme-presets'
import { playCocoTactileSfx } from './coco-tactile-sfx'
import { CocoThemeEmblem } from './CocoThemeEmblem'

export function CocoDynamicIslandPill(): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const [preset, setPreset] = useState(getActiveCocoThemePreset)
  const [fx, setFx] = useState(readCocoThemeFxSettings)
  const [panelPos, setPanelPos] = useState<{ top: number; right: number }>({ top: 42, right: 16 })
  const rootRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const openMarketplacePage = useAppStore((s) => s.openMarketplacePage)
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)
  const openSettingsPage = useAppStore((s) => s.openSettingsPage)

  const sync = useCallback((): void => {
    setPreset(getActiveCocoThemePreset())
    setFx(readCocoThemeFxSettings())
  }, [])

  const updatePanelPos = useCallback((): void => {
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) {
      return
    }
    const right = Math.max(12, Math.round(window.innerWidth - rect.right))
    const top = Math.max(38, Math.round(rect.bottom + 6))
    setPanelPos({ top, right })
  }, [])

  useEffect(() => {
    window.addEventListener(COCO_THEME_CHANGED_EVENT, sync)
    return () => window.removeEventListener(COCO_THEME_CHANGED_EVENT, sync)
  }, [sync])

  useLayoutEffect(() => {
    if (!expanded) {
      return
    }
    updatePanelPos()
    window.addEventListener('resize', updatePanelPos)
    return () => window.removeEventListener('resize', updatePanelPos)
  }, [expanded, updatePanelPos])

  useEffect(() => {
    if (!expanded) {
      return
    }
    const onPointerDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setExpanded(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setExpanded(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [expanded])

  const handleToggleBgm = (e: React.MouseEvent): void => {
    e.stopPropagation()
    const next = !fx.bgmEnabled
    writeCocoThemeFxSettings({ bgmEnabled: next })
    sync()
  }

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
    <div
      ref={rootRef}
      className="relative mx-1 inline-flex shrink-0 items-center self-center"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <div className="coco-dynamic-island inline-flex h-[24px] items-center gap-1.5 px-2 text-[11px] text-foreground select-none">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          title="展开 Coco 灵动控制中心"
          className="inline-flex cursor-pointer items-center gap-1.5 font-medium transition-opacity hover:opacity-90"
        >
          <CocoThemeEmblem
            themeId={preset.id}
            color={preset.palette.accent}
            accentColor={preset.palette.messageAction}
            className="size-3.5 shrink-0"
          />
          <span className="max-w-[110px] truncate">{preset.label}</span>
          <ChevronDown
            className={cn(
              'size-3 text-muted-foreground transition-transform duration-200',
              expanded && 'rotate-180'
            )}
          />
        </button>

        <span className="h-3 w-px bg-border/80" aria-hidden="true" />

        <button
          type="button"
          onClick={handleToggleBgm}
          title={fx.bgmEnabled ? '关闭背景音乐' : '开启背景音乐'}
          aria-label={fx.bgmEnabled ? '关闭背景音乐' : '开启背景音乐'}
          className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-accent/70 active:scale-90"
        >
          {fx.bgmEnabled ? (
            <Music className="size-3 text-primary" />
          ) : (
            <VolumeX className="size-3 text-muted-foreground" />
          )}
        </button>
      </div>

      {expanded && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              className="coco-dynamic-island-panel fixed z-50 w-[320px] p-3.5 text-popover-foreground"
              style={
                {
                  top: `${panelPos.top}px`,
                  right: `${panelPos.right}px`,
                  WebkitAppRegion: 'no-drag'
                } as React.CSSProperties
              }
            >
              <div className="flex items-center justify-between gap-2 pb-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <CocoThemeEmblem
                    themeId={preset.id}
                    color={preset.palette.accent}
                    accentColor={preset.palette.messageAction}
                    className="size-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-semibold text-foreground">
                      {preset.label}
                    </div>
                    <div className="truncate text-[10.5px] text-muted-foreground">
                      {preset.lockedMode === 'light' ? '浅色液态玻璃' : '深色液态玻璃'} ·
                      全主题自适应
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="收起灵动控制中心"
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-muted/60 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 border-t border-border/50 py-2.5">
                {COCO_THEME_PRESETS.map((item) => {
                  const active = item.id === preset.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTheme(item.id)}
                      className={cn(
                        'flex min-w-0 cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1.5 text-left text-[11px] font-medium transition-all active:scale-[0.97]',
                        active
                          ? 'border-primary/60 bg-primary/14 text-foreground shadow-xs'
                          : 'border-border/60 bg-background/45 text-muted-foreground hover:border-border hover:bg-accent/55 hover:text-foreground'
                      )}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.palette.accent }}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="grid grid-cols-3 gap-1.5 border-t border-border/50 pt-2.5">
                <button
                  type="button"
                  onClick={handleToggleBgm}
                  className={cn(
                    'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-[10.5px] font-medium transition-all active:scale-95',
                    fx.bgmEnabled
                      ? 'border-primary/45 bg-primary/14 text-foreground'
                      : 'border-border/60 bg-background/45 text-muted-foreground hover:bg-accent/55 hover:text-foreground'
                  )}
                >
                  {fx.bgmEnabled ? (
                    <Music className="size-3.5 text-primary" />
                  ) : (
                    <VolumeX className="size-3.5" />
                  )}
                  <span>{fx.bgmEnabled ? '音乐已开' : '音乐已关'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false)
                    openMarketplacePage('skills')
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-border/60 bg-background/45 px-2 py-2 text-[10.5px] font-medium text-muted-foreground transition-all hover:bg-accent/55 hover:text-foreground active:scale-95"
                >
                  <Sparkles className="size-3.5 text-primary" />
                  <span>技能规范</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false)
                    openSettingsTarget({ pane: 'appearance', repoId: null })
                    openSettingsPage()
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-border/60 bg-background/45 px-2 py-2 text-[10.5px] font-medium text-muted-foreground transition-all hover:bg-accent/55 hover:text-foreground active:scale-95"
                >
                  <Palette className="size-3.5 text-primary" />
                  <span>外观设置</span>
                </button>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  )
}
