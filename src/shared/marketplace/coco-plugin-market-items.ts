import type {
  CocoPluginMarketItem,
  MarketplaceCategoryDef,
  PluginMarketCategoryId
} from './coco-marketplace-types'
import { COCO_PLUGIN_MARKET_OFFICE_AND_DEV } from './coco-plugin-market-office-dev'
import { COCO_PLUGIN_MARKET_CN_PLATFORM } from './coco-plugin-market-cn-platform'
import { COCO_PLUGIN_MARKET_CN_CLOUD } from './coco-plugin-market-cn-cloud'
import { COCO_PLUGIN_MARKET_BROWSER_AND_DATA } from './coco-plugin-market-browser-data'

export const COCO_PLUGIN_MARKET_CATEGORIES: readonly MarketplaceCategoryDef<PluginMarketCategoryId>[] =
  [
    { id: 'all', label: '精选' },
    { id: 'cn-platform', label: '国内生态' },
    { id: 'office', label: '办公协作' },
    { id: 'dev', label: '研发工具' },
    { id: 'browser', label: '浏览器与检索' },
    { id: 'data', label: '数据库与云' },
    { id: 'design', label: '设计创意' },
    { id: 'productivity', label: '效率与 AI' }
  ]

export const COCO_PLUGIN_MARKET_ITEMS: readonly CocoPluginMarketItem[] = [
  ...COCO_PLUGIN_MARKET_OFFICE_AND_DEV,
  ...COCO_PLUGIN_MARKET_CN_PLATFORM,
  ...COCO_PLUGIN_MARKET_CN_CLOUD,
  ...COCO_PLUGIN_MARKET_BROWSER_AND_DATA
]
