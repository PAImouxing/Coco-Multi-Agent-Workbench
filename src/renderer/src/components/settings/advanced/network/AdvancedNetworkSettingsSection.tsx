import type React from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { useAppStore } from '../../../../store/index'
import { Button } from '../../../ui/button'
import { getAdvancedNetworkSearchEntries } from './advanced-network-search'
import { NodeDistMirrorSettingField } from './NodeDistMirrorSettingField'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { NODE_DIST_MIRROR_SETTINGS_TARGET_ID } from '../../navigation/settings-navigation-types'
import { useTranslate } from '@/i18n/use-translate'

type AdvancedNetworkSettingsSectionProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}

export function AdvancedNetworkSettingsSection({
  settings,
  updateSettings
}: AdvancedNetworkSettingsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const openSettingsTarget = useAppStore((state) => state.openSettingsTarget)

  return (
    <SearchableSetting
      title={t('auto.components.settings.AdvancedNetworkSettingsSection.c46cdbbd4e', 'Network')}
      description={t(
        'auto.components.settings.AdvancedNetworkSettingsSection.nodeDistMirrorDescription',
        'Optional base URL for downloading Node.js binaries in isolated environments.'
      )}
      keywords={getAdvancedNetworkSearchEntries()[0].keywords}
      className="space-y-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5">
        <p className="text-xs text-muted-foreground">
          {t(
            'coco.settings.advancedNetwork.proxyMovedHint',
            '专属代理线路、绕过规则与出口 IP 检测已统一移至「设置 / 通用 → Coco 客户端网络」。'
          )}
        </p>
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="shrink-0"
          onClick={() => openSettingsTarget({ pane: 'general', repoId: null })}
        >
          {t('coco.settings.advancedNetwork.openGeneralNetwork', '前往通用网络设置')}
          <ArrowUpRight className="size-3" />
        </Button>
      </div>

      <div id={NODE_DIST_MIRROR_SETTINGS_TARGET_ID}>
        <NodeDistMirrorSettingField
          value={settings.nodeDistMirrorUrl}
          onCommit={(nodeDistMirrorUrl) => updateSettings({ nodeDistMirrorUrl })}
        />
      </div>
    </SearchableSetting>
  )
}
