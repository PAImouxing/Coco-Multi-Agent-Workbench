import type { SettingsSearchEntry } from '../../search/settings-search'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const getAdvancedNetworkSearchEntries = createLocalizedCatalog((): SettingsSearchEntry[] => [
  {
    title: translate(
      'auto.components.settings.AdvancedNetworkSettingsSection.c46cdbbd4e',
      'Network'
    ),
    description: translate(
      'auto.components.settings.AdvancedNetworkSettingsSection.nodeDistMirrorDescription',
      'Optional base URL for downloading Node.js binaries in isolated environments.'
    ),
    keywords: [
      ...translateSearchKeyword('auto.components.settings.general.search.c56cb6f1c2', 'network'),
      ...translateSearchKeyword('auto.components.settings.general.search.nodeDistMirror', 'mirror'),
      ...translateSearchKeyword('auto.components.settings.general.search.nodeDistNodejs', 'nodejs')
    ]
  }
])
