import type {
  CocoSkillMarketItem,
  MarketplaceCategoryDef,
  SkillMarketCategoryId
} from './coco-marketplace-types'
import { COCO_SKILL_MARKET_CN_OFFICE } from './coco-skill-market-cn-office'
import { COCO_SKILL_MARKET_CN_CONTENT } from './coco-skill-market-cn-content'
import { COCO_SKILL_MARKET_CN_FINANCE } from './coco-skill-market-cn-finance'
import { COCO_SKILL_MARKET_CN_DEV } from './coco-skill-market-cn-dev'
import { COCO_SKILL_MARKET_REMOTE_ITEMS } from './coco-skill-market-remote'

export const COCO_SKILL_MARKET_CATEGORIES: readonly MarketplaceCategoryDef<SkillMarketCategoryId>[] =
  [
    { id: 'all', label: '精选' },
    { id: 'documents', label: '办公管理' },
    { id: 'content', label: '内容创作' },
    { id: 'marketing', label: '营销电商' },
    { id: 'finance', label: '金融分析' },
    { id: 'research', label: '教育科研' },
    { id: 'legal', label: '法律财税' },
    { id: 'engineering', label: '产品研发' },
    { id: 'debugging', label: '调试测试' },
    { id: 'frontend', label: '设计视觉' },
    { id: 'planning', label: '规划拆解' },
    { id: 'workflow', label: '效率工具' }
  ]

export const COCO_SKILL_MARKET_ITEMS: readonly CocoSkillMarketItem[] = [
  ...COCO_SKILL_MARKET_CN_OFFICE,
  ...COCO_SKILL_MARKET_CN_CONTENT,
  ...COCO_SKILL_MARKET_CN_FINANCE,
  ...COCO_SKILL_MARKET_CN_DEV,
  ...COCO_SKILL_MARKET_REMOTE_ITEMS
]
