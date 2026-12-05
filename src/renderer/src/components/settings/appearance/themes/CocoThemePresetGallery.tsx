import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Store } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { requestPluginBrowse } from '@/store/plugins/navigation/plugin-preview-request'
import {
  COCO_THEME_CHANGED_EVENT,
  COCO_THEME_PRESETS,
  ensureCocoThemePresetSync,
  getActiveCocoThemePreset,
  hasCocoBootSequencePlayed,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  readStoredCocoThemeId,
  requestCocoBootReplay,
  shouldRunCocoBootSequence,
  writeCocoThemeFxSettings,
  writeStoredCocoThemeId,
  type CocoThemeId,
  type CocoThemePreset
} from './coco-theme-presets'
import { playCocoTactileSfx } from './coco-tactile-sfx'
import { CocoThemeCharacterControls } from './CocoThemeCharacterControls'
import { CocoThemeEmblem } from './CocoThemeEmblem'

export function CocoThemePresetGallery({
  settings,
  updateSettings,
  applyTheme
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  applyTheme: (theme: 'system' | 'dark' | 'light') => void
}): React.JSX.Element {
  const t = useTranslate()
  const [activeId, setActiveId] = useState<CocoThemeId>(() => readStoredCocoThemeId())
  const [fx, setFx] = useState(() => readCocoThemeFxSettings())
  const [bootMode, setBootMode] = useState(() => readCocoBootMode())
  const [activePreset, setActivePreset] = useState<CocoThemePreset>(() =>
    getActiveCocoThemePreset()
  )
  const [customAssets, setCustomAssets] = useState(() =>
    readCocoThemeCustomAssets(getActiveCocoThemePreset().id)
  )

  const syncAll = useCallback((): void => {
    const current = getActiveCocoThemePreset()
    setActiveId(readStoredCocoThemeId())
    setFx(readCocoThemeFxSettings())
    setBootMode(readCocoBootMode())
    setActivePreset(current)
    setCustomAssets(readCocoThemeCustomAssets(current.id))
  }, [])

  useEffect(() => {
    ensureCocoThemePresetSync()
    window.addEventListener(COCO_THEME_CHANGED_EVENT, syncAll)
    return () => window.removeEventListener(COCO_THEME_CHANGED_EVENT, syncAll)
  }, [syncAll])

  const handleSelectTheme = (preset: CocoThemePreset): void => {
    writeStoredCocoThemeId(preset.id)
    writeCocoThemeFxSettings({
      bootStyle: preset.styleProfile.defaultBootStyle,
      bootExitFx: preset.styleProfile.defaultExitFx,
      resumeFx: preset.styleProfile.defaultResumeFx
    })
    if (settings.theme !== preset.lockedMode) {
      updateSettings({ theme: preset.lockedMode })
      applyTheme(preset.lockedMode)
    }
    if (readCocoThemeFxSettings().uiSfxEnabled) {
      playCocoTactileSfx(preset.id, 'switch')
    }
    syncAll()
    if (shouldRunCocoBootSequence(readCocoBootMode(), hasCocoBootSequencePlayed(preset.id))) {
      requestCocoBootReplay()
    }
  }

  const handleCopyPalette = (preset: CocoThemePreset): void => {
    const payload = JSON.stringify(
      {
        id: preset.id,
        name: preset.label,
        mode: preset.lockedMode,
        palette: preset.palette
      },
      null,
      2
    )
    void navigator.clipboard.writeText(payload).then(() => {
      toast.success(
        t('settings.appearance.cocoThemeCopied', '已复制「{{name}}」主题色板', {
          name: preset.label
        })
      )
    })
  }

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between gap-3 px-1">
        <div>
          <h3 className="text-base font-semibold leading-tight text-foreground">
            {t('auto.components.settings.AppearancePane.932ff1fbff', '角色与机能主题工作台')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            6 套精选单模式高对比主题 · 独立内部卡片骨架 + 专属可交互开机台（Alt+Shift+R 随时呼出）
          </p>
        </div>
        {!isWebClientLocation() ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => requestPluginBrowse('themes')}
          >
            <Store className="size-3.5" />
            {t('auto.components.settings.AppearanceThemeControl.browseThemes', '浏览更多主题')}
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {COCO_THEME_PRESETS.map((preset) => {
          const isCurrent = activeId === preset.id
          const p = preset.palette

          return (
            <div
              key={preset.id}
              className="flex flex-col justify-between overflow-hidden rounded-xl border bg-card p-3 transition-all"
              style={{
                borderColor: isCurrent ? p.accent : undefined
              }}
            >
              {/* One-click miniature preview */}
              <button
                type="button"
                onClick={() => handleSelectTheme(preset)}
                className="relative mb-2.5 flex h-24 w-full cursor-pointer overflow-hidden rounded-lg border text-left transition-transform hover:scale-[1.01]"
                style={{
                  backgroundColor: p.canvas,
                  borderColor: p.border
                }}
              >
                <div
                  className="flex w-11 shrink-0 flex-col items-center justify-between border-r py-2"
                  style={{
                    backgroundImage: p.sidebarGradient,
                    borderColor: p.border
                  }}
                >
                  <CocoThemeEmblem
                    themeId={preset.id}
                    color={p.accent}
                    accentColor={p.messageAction}
                    className="size-5"
                  />
                  <span className="h-1 w-5 rounded-full" style={{ backgroundColor: p.accent }} />
                </div>

                <div className="relative flex flex-1 flex-col justify-between overflow-hidden p-2.5">
                  {preset.lockedMode === 'dark' ? (
                    <img
                      src={preset.styleProfile.backdropUrl}
                      alt=""
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45"
                    />
                  ) : null}
                  <div className="relative z-10 flex items-center justify-between">
                    <span
                      className="font-mono text-[9px] font-bold tracking-widest"
                      style={{ color: p.text }}
                    >
                      {preset.styleProfile.statusBadge}
                    </span>
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: p.messageAction }}
                    />
                  </div>
                  <div className="relative z-10 space-y-1.5">
                    <div
                      className="h-3 w-4/5 rounded border"
                      style={{ backgroundColor: p.surface, borderColor: p.border }}
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-11 rounded" style={{ backgroundColor: p.accent }} />
                      <span
                        className="h-2 w-10 rounded"
                        style={{ backgroundColor: p.accentSurface }}
                      />
                    </div>
                  </div>
                </div>
              </button>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectTheme(preset)}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {preset.label}
                    </span>
                    {isCurrent ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {preset.subtitle}
                  </div>
                </button>
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon-xs"
                  onClick={() => handleCopyPalette(preset)}
                  aria-label={`复制「${preset.label}」主题色板`}
                >
                  <Copy className="size-3.5" />
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      <CocoThemeCharacterControls
        activePreset={activePreset}
        fx={fx}
        bootMode={bootMode}
        customAssets={customAssets}
        onRefresh={syncAll}
      />
    </section>
  )
}
