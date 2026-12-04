import { FolderOpen, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import {
  mergeCustomBrowserUserDataDir,
  normalizeCustomBrowserUserDataDirs,
  removeCustomBrowserUserDataDir
} from '../../../../../../shared/browser/profiles/custom-browser-user-data-dir'
import { Button } from '../../../ui/button'
import { useAppStore } from '../../../../store/index'
import { useTranslate } from '@/i18n/use-translate'

type DetectedBrowserSummary = {
  family: string
  sourceId?: string
  label: string
  profiles: { name: string; directory: string }[]
}

type CustomBrowserDirsSectionProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
  detectedBrowsers: DetectedBrowserSummary[]
}

export function CustomBrowserDirsSection({
  settings,
  updateSettings,
  detectedBrowsers
}: CustomBrowserDirsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const fetchDetectedBrowsers = useAppStore((state) => state.fetchDetectedBrowsers)
  const customDirs = normalizeCustomBrowserUserDataDirs(settings.customBrowserUserDataDirs)

  const handleAddDirectory = async (): Promise<void> => {
    const picked = await window.api.shell.pickDirectory({})
    if (!picked) {
      return
    }
    const next = mergeCustomBrowserUserDataDir(customDirs, picked)
    if (next.length === customDirs.length) {
      toast.info(t('coco.settings.browser.customDirs.duplicate', '该浏览器数据目录已添加过。'))
      return
    }
    await updateSettings({ customBrowserUserDataDirs: next })
    await fetchDetectedBrowsers()
    toast.success(
      t(
        'coco.settings.browser.customDirs.added',
        '已添加自定义浏览器目录，可在「导入 Cookie」中选择其下账户。'
      )
    )
  }

  const handleRemoveDirectory = async (id: string): Promise<void> => {
    const next = removeCustomBrowserUserDataDir(customDirs, id)
    await updateSettings({ customBrowserUserDataDirs: next })
    await fetchDetectedBrowsers()
  }

  return (
    <div className="space-y-2 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <FolderOpen className="size-3.5 text-muted-foreground" />
            <span>
              {t('coco.settings.browser.customDirs.title', '自定义 Chrome / Chromium 数据目录')}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {t(
              'coco.settings.browser.customDirs.description',
              '支持多开快捷方式（--user-data-dir）或便携版 Chrome（如 D 盘目录），添加后可在「导入 Cookie」中直接选择旗下全部账户。'
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="shrink-0"
          onClick={() => void handleAddDirectory()}
        >
          <Plus className="size-3" />
          {t('coco.settings.browser.customDirs.addButton', '添加目录…')}
        </Button>
      </div>

      {customDirs.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          {customDirs.map((dir) => {
            const matched = detectedBrowsers.find((browser) => browser.sourceId === dir.id)
            const profileCount = matched?.profiles.length ?? 0
            return (
              <div
                key={dir.id}
                className="flex items-center justify-between gap-2 rounded border border-border/50 bg-background/60 px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-medium text-foreground">
                      {dir.label}
                    </span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {profileCount > 0
                        ? t(
                            'coco.settings.browser.customDirs.profileCount',
                            '已识别 {{count}} 个账户',
                            {
                              count: profileCount
                            }
                          )
                        : t('coco.settings.browser.customDirs.noCookies', '未检测到 Cookies')}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[10px] text-muted-foreground">
                    {dir.userDataDir}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost-muted-destructive"
                  size="icon-xs"
                  className="shrink-0"
                  aria-label={t('coco.settings.browser.customDirs.remove', '移除目录')}
                  onClick={() => void handleRemoveDirectory(dir.id)}
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            )
          })}
        </div>
      ) : null}

      <p className="text-[10.5px] leading-relaxed text-muted-foreground">
        {t(
          'coco.settings.browser.customDirs.v20Notice',
          '提示：Windows 上 Chrome 127+ 默认启用 v20 应用绑定加密（App-Bound Encryption），导入时会自动跳过受 v20 保护的登录态 Cookie；若 Google 等账号未能导入，建议直接在 Coco 内置浏览器登录一次（各配置文件独立持久化）。'
        )}
      </p>
    </div>
  )
}
