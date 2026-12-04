import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  DEFAULT_LEFT_SIDEBAR_TINT_COLOR,
  DEFAULT_LEFT_SIDEBAR_TINT_OPACITY
} from '../../../../../shared/sidebar-list/appearance/left-sidebar-appearance'
import { UI_LANGUAGE_SYSTEM } from '../../../../../shared/i18n/ui-language'

const DEVICE_DEFAULT_RESET_PATCH: Partial<GlobalSettings> = {
  theme: 'system',
  pluginAppTheme: null,
  pluginAppThemeLight: null,
  pluginAppThemeDark: null,
  editorThemeLight: null,
  editorThemeDark: null,
  pluginIconTheme: null,
  leftSidebarAppearanceMode: 'default',
  leftSidebarTintColor: DEFAULT_LEFT_SIDEBAR_TINT_COLOR,
  leftSidebarTintOpacity: DEFAULT_LEFT_SIDEBAR_TINT_OPACITY,
  uiLanguage: UI_LANGUAGE_SYSTEM,
  reduceVisualEffects: false,
  showTitlebarAppName: true,
  editorWordWrap: true,
  editorMinimapEnabled: false,
  editorInlineBlame: false
}

export function RestoreDeviceDefaultsButton({
  updateSettings,
  applyTheme
}: {
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
  applyTheme: (theme: 'system' | 'dark' | 'light') => void
}): React.JSX.Element {
  const t = useTranslate()
  const [restoring, setRestoring] = useState(false)

  const handleRestore = async (): Promise<void> => {
    if (restoring) {
      return
    }
    const confirmed = window.confirm(
      t(
        'settings.general.restoreDeviceDefaultsConfirm',
        '确定将本设备的通用与外观偏好恢复为默认设置吗？（不会删除已添加的项目、工作区或自定义 API 令牌）'
      )
    )
    if (!confirmed) {
      return
    }
    setRestoring(true)
    try {
      await updateSettings(DEVICE_DEFAULT_RESET_PATCH)
      applyTheme('system')
      window.localStorage.removeItem('coco:theme-preset-light')
      window.localStorage.removeItem('coco:theme-preset-dark')
      window.dispatchEvent(new CustomEvent('coco:theme-preset-changed'))
      toast.success(t('settings.general.restoreDeviceDefaultsDone', '已恢复设备默认设置'))
    } finally {
      setRestoring(false)
    }
  }

  return (
    <Button
      type="button"
      size="xs"
      variant="ghost"
      disabled={restoring}
      onClick={() => void handleRestore()}
      className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
    >
      <RotateCcw className="size-3.5" />
      <span className="max-sm:sr-only">
        {t('settings.general.restoreDeviceDefaults', '恢复设备默认设置')}
      </span>
    </Button>
  )
}
