import { useCallback, useEffect, useState } from 'react'
import { Copy, Moon, Store, Sun } from 'lucide-react'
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
  getActiveCocoThemeMode,
  getActiveCocoThemePreset,
  readCocoBootMode,
  readCocoThemeCustomAssets,
  readCocoThemeFxSettings,
  readStoredCocoThemePreset,
  writeCocoThemeFxSettings,
  writeStoredCocoThemePreset,
  type CocoThemeAppearance,
  type CocoThemeId,
  type CocoThemePreset
} from './coco-theme-presets'
import { playCocoUiSfx } from './coco-boot-audio'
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
  const [lightPresetId, setLightPresetId] = useState<CocoThemeId>(() =>
    readStoredCocoThemePreset('light')
  )
  const [darkPresetId, setDarkPresetId] = useState<CocoThemeId>(() =>
    readStoredCocoThemePreset('dark')
  )
  const [activeMode, setActiveMode] = useState<CocoThemeAppearance>(getActiveCocoThemeMode)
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
    setActiveMode(getActiveCocoThemeMode())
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
    writeCocoThemeFxSettings({
      bootStyle: preset.styleProfile.defaultBootStyle,
      bootExitFx: preset.styleProfile.defaultExitFx,
      resumeFx: preset.styleProfile.defaultResumeFx
    })
    if (readCocoThemeFxSettings().uiSfxEnabled) {
      playCocoUiSfx(preset.id, 'select')
    }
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
            {t('auto.components.settings.AppearancePane.932ff1fbff', '角色与机能主题工作台')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            9 套旗舰独立 UI 骨架 · 内置高清背景、专属徽标、开屏仪式与交互音效（Alt+Shift+R
            随时呼出）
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
          const lightPicked = lightPresetId === preset.id
          const darkPicked = darkPresetId === preset.id
          const isCurrent =
            (activeMode === 'light' && lightPicked) || (activeMode === 'dark' && darkPicked)
          const previewPalette = preset.previews[activeMode]

          return (
            <div
              key={preset.id}
              className="flex flex-col justify-between overflow-hidden rounded-xl border bg-card/60 p-3 transition-colors"
              style={{
                borderColor: isCurrent ? previewPalette.accent : undefined
              }}
            >
              {/* Miniature workbench preview with theme-specific emblem */}
              <div
                className="relative mb-2.5 flex h-20 w-full overflow-hidden rounded-lg border"
                style={{
                  backgroundColor: previewPalette.canvas,
                  borderColor: previewPalette.border
                }}
              >
                {/* Mini sidebar */}
                <div
                  className="flex w-11 shrink-0 flex-col items-center justify-between border-r py-2"
                  style={{
                    backgroundImage: previewPalette.sidebarGradient,
                    borderColor: previewPalette.border
                  }}
                >
                  <CocoThemeEmblem
                    themeId={preset.id}
                    color={previewPalette.accent}
                    accentColor={previewPalette.messageAction}
                    className="size-5"
                  />
                  <div className="flex flex-col gap-1">
                    <span
                      className="h-1 w-5 rounded-full"
                      style={{ backgroundColor: previewPalette.accent }}
                    />
                    <span
                      className="h-1 w-4 rounded-full opacity-45"
                      style={{ backgroundColor: previewPalette.textMuted }}
                    />
                  </div>
                </div>

                {/* Mini workspace canvas with built-in high-res backdrop */}
                <div className="relative flex flex-1 flex-col justify-between overflow-hidden p-2">
                  <img
                    src={preset.styleProfile.backdropUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45"
                  />
                  <div className="relative z-10 flex items-center justify-between">
                    <span
                      className="font-mono text-[9px] font-semibold tracking-widest"
                      style={{ color: previewPalette.textMuted }}
                    >
                      {preset.codeName} // {preset.id.toUpperCase()}
                    </span>
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: previewPalette.messageAction }}
                    />
                  </div>
                  <div className="relative z-10 space-y-1">
                    <div
                      className="h-2.5 w-3/4 rounded"
                      style={{ backgroundColor: previewPalette.accentSurface }}
                    />
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-10 rounded"
                        style={{ backgroundColor: previewPalette.accent }}
                      />
                      <span
                        className="h-2 w-12 rounded opacity-45"
                        style={{ backgroundColor: previewPalette.border }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Title + Copy */}
              <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{preset.label}</div>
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

              {/* Light / Dark mode selector buttons */}
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant={lightPicked ? 'default' : 'outline'}
                  onClick={() => handleSelectMode(preset, 'light')}
                >
                  <Sun className="size-3" />
                  浅色
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={darkPicked ? 'default' : 'outline'}
                  onClick={() => handleSelectMode(preset, 'dark')}
                >
                  <Moon className="size-3" />
                  深色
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
