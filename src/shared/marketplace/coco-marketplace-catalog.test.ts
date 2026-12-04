import { describe, expect, it } from 'vitest'
import {
  COCO_PLUGIN_MARKET_CATEGORIES,
  COCO_PLUGIN_MARKET_ITEMS,
  COCO_SKILL_MARKET_CATEGORIES,
  COCO_SKILL_MARKET_ITEMS,
  filterMarketplaceItems
} from './coco-marketplace-catalog'

describe('coco-marketplace-catalog', () => {
  it('defines unique, valid plugin and skill entries with complete metadata and categories', () => {
    const pluginCategoryIds = new Set(COCO_PLUGIN_MARKET_CATEGORIES.map((c) => c.id))
    const skillCategoryIds = new Set(COCO_SKILL_MARKET_CATEGORIES.map((c) => c.id))

    expect(COCO_PLUGIN_MARKET_ITEMS.length).toBeGreaterThanOrEqual(20)
    expect(COCO_SKILL_MARKET_ITEMS.length).toBeGreaterThanOrEqual(20)

    const pluginIds = new Set<string>()
    for (const item of COCO_PLUGIN_MARKET_ITEMS) {
      expect(pluginIds.has(item.id)).toBe(false)
      pluginIds.add(item.id)
      expect(pluginCategoryIds.has(item.category)).toBe(true)
      expect(item.repoUrl.startsWith('https://github.com/')).toBe(true)
      if (item.install.kind === 'stdio') {
        expect(item.install.command.length).toBeGreaterThan(0)
        expect(item.install.args.length).toBeGreaterThan(0)
      } else {
        expect(item.install.url.startsWith('https://')).toBe(true)
      }
    }

    const skillIds = new Set<string>()
    for (const item of COCO_SKILL_MARKET_ITEMS) {
      expect(skillIds.has(item.id)).toBe(false)
      skillIds.add(item.id)
      expect(skillCategoryIds.has(item.category)).toBe(true)
      expect(item.repoUrl.startsWith('https://github.com/')).toBe(true)
      expect(item.rawSkillUrl.startsWith('https://raw.githubusercontent.com/')).toBe(true)
      expect(item.rawSkillUrl.endsWith('/SKILL.md')).toBe(true)
    }
  })

  it('filters marketplace items by category, keyword query, and installed-only toggle', () => {
    const feishuMatches = filterMarketplaceItems(COCO_PLUGIN_MARKET_ITEMS, {
      category: 'office',
      query: '飞书',
      installedOnly: false,
      installedIds: new Set()
    })
    expect(feishuMatches.some((item) => item.id === 'feishu')).toBe(true)
    expect(feishuMatches.every((item) => item.category === 'office')).toBe(true)

    const installedOnly = filterMarketplaceItems(COCO_SKILL_MARKET_ITEMS, {
      category: 'all',
      query: '',
      installedOnly: true,
      installedIds: new Set(['systematic-debugging', 'pdf'])
    })
    expect(installedOnly.map((item) => item.id).sort()).toEqual(['pdf', 'systematic-debugging'])
  })
})
