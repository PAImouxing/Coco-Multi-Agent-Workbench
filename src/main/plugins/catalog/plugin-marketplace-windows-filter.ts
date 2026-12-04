import {
  isMarketplaceListingSupported,
  type PluginMarketplaceEntry
} from '../../../shared/plugins/catalog/plugin-marketplace'
import { isWindowsCompatiblePluginMetadata } from '../../../shared/plugins/platform/plugin-windows-compatibility'

export function isSupportedWindowsMarketplaceEntry(entry: PluginMarketplaceEntry): boolean {
  return (
    isMarketplaceListingSupported(entry.categories) &&
    isWindowsCompatiblePluginMetadata({
      pluginKey: entry.id,
      name: 'releases' in entry ? entry.releases?.[0]?.name : undefined,
      description: entry.description
    })
  )
}
