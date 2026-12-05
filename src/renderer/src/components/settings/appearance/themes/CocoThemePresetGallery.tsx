import { useCallback, useEffect, useState } from 'react'
import { Copy, Moon, Store, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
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
  getCocoThemeCircleStyle,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  readStoredCocoThemePreset,
  writeStoredCocoThemePreset,
  type CocoThemeAppearance,
  type CocoThemeId,
  type CocoThemePreset
} from './coco-theme-presets'
import { CocoThemeCharacterControls } from './CocoThemeCharacterControls'

function circleEdgeShadow(mode: CocoThemeAppearance): string {
  return mode === 'dark'
    ? 'inset 0 0 0 1px rgb(255 255 255 / 0.14), 0 1px 2px rgb(0 0 0 / 0.18)'
    : 'inset 0 0 0 1px rgb(0 0 0 / 0.10), 0 1px 2px rgb(0 0 0 / 0.08)'
}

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
  const [lightPresetId, setLightPresetId] = useState<CocoThemeId>(() =>
    readStoredCocoThemePreset('light')
  )
  const [darkPresetId, setDarkPresetId] = useState<CocoThemeId>(() =>
    readStoredCocoThemePreset('dark')
  )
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
    setLightPresetId(readStoredCocoThemePreset('light'))
    setDarkPresetId(readStoredCocoThemePreset('dark'))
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

  const handleSelectMode = (preset: CocoThemePreset, mode: CocoThemeAppearance): void => {
    writeStoredCocoThemePreset(mode, preset.id)
    if (settings.theme !== mode) {
      updateSettings({ theme: mode })
      applyTheme(mode)
    }
    syncAll()
  }

  const handleCopyPalette = (preset: CocoThemePreset): void => {
    const payload = JSON.stringify(
      { id: preset.id, name: preset.label, codeName: preset.codeName, colors: preset.previews },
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
            {t('auto.components.settings.AppearancePane.932ff1fbff', '角色主题工作台')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            每套主题含浅/深双色板、专属角色线稿暗纹、机能斜纹与专属语音开机仪式
          </p>
        </div>
        {!isWebClientLocation() ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => requestPluginBrowse('themes')}
            className="h-8 gap-1.5 rounded-lg text-xs"
          >
            <Store className="size-3.5" />
            {t('auto.components.settings.AppearanceThemeControl.browseThemes', '浏览更多主题')}
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {COCO_THEME_PRESETS.map((preset) => {
          const lightPicked = lightPresetId === preset.id
          const darkPicked = darkPresetId === preset.id
          return (
            <div
              key={preset.id}
              className="flex flex-col justify-between rounded-xl border border-border/60 bg-card/40 p-3 shadow-xs/5 transition-colors hover:border-border"
            >
              <div className="flex min-h-16 items-center justify-center gap-2.5 px-2 pt-1.5 pb-2">
                {(['light', 'dark'] as const).map((mode) => {
                  const isPicked = mode === 'light' ? lightPicked : darkPicked
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-label={`${preset.label} ${mode === 'light' ? '浅色' : '深色'}`}
                      aria-pressed={isPicked}
                      title={`${preset.label} · ${mode === 'light' ? '浅色模式' : '深色模式'}`}
                      onClick={() => handleSelectMode(preset, mode)}
                      className={cn(
                        'relative flex size-[68px] shrink-0 transform-gpu cursor-pointer items-center justify-center rounded-full p-1.5 outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring',
                        isPicked && 'hover:scale-100'
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="relative block size-14 shrink-0 overflow-hidden rounded-full border-2 border-background"
                        style={{ boxShadow: circleEdgeShadow(mode) }}
                      >
                        <span
                          className="absolute inset-0 rounded-full"
                          style={getCocoThemeCircleStyle(preset.previews[mode], mode)}
                        />
                      </span>
                      {isPicked ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full"
                            style={{ boxShadow: 'inset 0 0 0 2px var(--ring)' }}
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute right-0.5 bottom-0.5 flex size-5 items-center justify-center rounded-full border border-border/70 bg-background text-foreground shadow-sm"
                          >
                            {mode === 'light' ? (
                              <Sun className="size-3" />
                            ) : (
                              <Moon className="size-3" />
                            )}
                          </span>
                        </>
                      ) : null}
                    </button>
                  )
                })}
              </div>

              <div className="mt-1 flex items-center justify-between gap-2 px-1 pt-1">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">
                    <span className="mr-1.5 font-mono text-[11px] text-muted-foreground">
                      {preset.codeName}
                    </span>
                    {preset.label}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {preset.subtitle}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyPalette(preset)}
                  title={t('settings.appearance.copyCocoThemePalette', '复制主题色板 JSON')}
                  aria-label={`复制 ${preset.label} 主题色板`}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <Copy className="size-3.5" />
                </button>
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
