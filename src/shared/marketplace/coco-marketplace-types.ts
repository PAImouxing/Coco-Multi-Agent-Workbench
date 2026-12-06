export type MarketplaceTab = 'experts' | 'skills' | 'plugins'

export type ExpertMarketCategoryId =
  | 'all'
  | 'engineering'
  | 'design'
  | 'office'
  | 'content'
  | 'marketing'
  | 'finance'
  | 'research'
  | 'legal'
  | 'data'
  | 'automation'

export type CocoExpertMarketItem = {
  id: string
  name: string
  description: string
  category: Exclude<ExpertMarketCategoryId, 'all'>
  roleLabel: string
  badge?: string
  featured?: boolean
  tags: string[]
  iconKey: string
  systemPrompt: string
  recommendedSkills?: string[]
  recommendedPlugins?: string[]
}

export type MarketplaceFeaturedCollection = {
  id: string
  tab: MarketplaceTab
  title: string
  subtitle: string
  categoryId: string
  iconKey: string
  quickItems: readonly { label: string; query: string }[]
}

export type MarketplaceCategoryDef<T extends string = string> = {
  id: T
  label: string
}

export type PluginMarketCategoryId =
  | 'all'
  | 'office'
  | 'cn-platform'
  | 'dev'
  | 'browser'
  | 'data'
  | 'design'
  | 'productivity'

export type SkillMarketCategoryId =
  | 'all'
  | 'documents'
  | 'engineering'
  | 'debugging'
  | 'frontend'
  | 'content'
  | 'marketing'
  | 'finance'
  | 'research'
  | 'legal'
  | 'planning'
  | 'workflow'

export type PluginCredentialField = {
  key: string
  label: string
  placeholder: string
  required?: boolean
  secret?: boolean
  target: 'env' | 'header'
  headerPrefix?: string
}

export type PluginInstallSpec =
  | {
      kind: 'stdio'
      command: string
      args: string[]
      fields?: PluginCredentialField[]
    }
  | {
      kind: 'http'
      url: string
      fields?: PluginCredentialField[]
    }

export type CocoPluginMarketItem = {
  id: string
  name: string
  description: string
  category: Exclude<PluginMarketCategoryId, 'all'>
  sourceLabel: string
  repoUrl: string
  badge?: string
  featured?: boolean
  tags: string[]
  iconKey: string
  install: PluginInstallSpec
}

export type CocoSkillMarketItem = {
  id: string
  name: string
  description: string
  category: Exclude<SkillMarketCategoryId, 'all'>
  sourceRepo: string
  repoUrl: string
  rawSkillUrl?: string
  inlineContent?: string
  badge?: string
  featured?: boolean
  tags: string[]
  iconKey: string
}

export type MarketplaceFilterOptions = {
  category: string
  query: string
  installedOnly: boolean
  installedIds: ReadonlySet<string>
}

export function filterMarketplaceItems<
  T extends {
    id: string
    name: string
    description: string
    category: string
    tags: readonly string[]
  }
>(items: readonly T[], options: MarketplaceFilterOptions): T[] {
  const normalizedQuery = options.query.trim().toLowerCase()
  return items.filter((item) => {
    if (options.category !== 'all' && item.category !== options.category) {
      return false
    }
    if (options.installedOnly && !options.installedIds.has(item.id)) {
      return false
    }
    if (!normalizedQuery) {
      return true
    }
    const haystack = [item.id, item.name, item.description, ...item.tags].join(' ').toLowerCase()
    return haystack.includes(normalizedQuery)
  })
}
