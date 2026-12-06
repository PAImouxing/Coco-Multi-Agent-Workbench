import { useMemo, useState } from 'react'
import {
  Blocks,
  BookmarkCheck,
  Bot,
  Check,
  FolderGit2,
  Plus,
  Search,
  Settings2,
  Sparkles,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import {
  COCO_EXPERT_MARKET_CATEGORIES,
  COCO_EXPERT_MARKET_ITEMS,
  COCO_MARKETPLACE_FEATURED_COLLECTIONS,
  COCO_PLUGIN_MARKET_CATEGORIES,
  COCO_PLUGIN_MARKET_ITEMS,
  COCO_SKILL_MARKET_CATEGORIES,
  COCO_SKILL_MARKET_ITEMS,
  filterMarketplaceItems,
  type CocoExpertMarketItem,
  type MarketplaceTab
} from '../../../../shared/marketplace/coco-marketplace-catalog'
import { Button } from '@/components/ui/button'
import { createBot, openBotHomeTabById, useBots } from '@/lib/bot-catalog'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { MarketplacePluginGrid, MarketplaceSkillGrid } from './MarketplaceCatalogGrids'
import { ExpertPreviewModal, MarketplaceExpertGrid } from './MarketplaceExpertGrid'
import { MarketplaceFeaturedRow } from './MarketplaceFeaturedRow'
import { CocoGithubSkillImportDialog } from './CocoGithubSkillImportDialog'
import { PluginConnectDialog } from './PluginConnectDialog'
import { SkillPreviewDialog } from './SkillPreviewDialog'
import { useMarketplaceState } from './use-marketplace-state'
import { loadSavedExpertIds, persistSavedExpertIds } from './marketplace-saved-experts'

export default function MarketplacePage(): React.JSX.Element {
  const marketplaceTab = useAppStore((state) => state.marketplaceTab)
  const setMarketplaceTab = useAppStore((state) => state.setMarketplaceTab)
  const closeMarketplacePage = useAppStore((state) => state.closeMarketplacePage)
  const openSettingsTarget = useAppStore((state) => state.openSettingsTarget)
  const openSettingsPage = useAppStore((state) => state.openSettingsPage)

  const [expertCategory, setExpertCategory] = useState('all')
  const [pluginCategory, setPluginCategory] = useState('all')
  const [skillCategory, setSkillCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [installedOnly, setInstalledOnly] = useState(false)
  const [savedExpertIds, setSavedExpertIds] = useState<string[]>(() => loadSavedExpertIds())
  const [previewExpert, setPreviewExpert] = useState<CocoExpertMarketItem | null>(null)
  const [busyExpertId, setBusyExpertId] = useState<string | null>(null)
  const [githubImportOpen, setGithubImportOpen] = useState(false)

  const bots = useBots()
  const localBotsByName = useMemo(() => {
    const map = new Map<string, (typeof bots)[number]>()
    for (const bot of bots) {
      if (bot.hostId === LOCAL_EXECUTION_HOST_ID) {
        map.set(bot.name.trim().toLowerCase(), bot)
      }
    }
    return map
  }, [bots])
  const createdBotNames = useMemo(() => new Set(localBotsByName.keys()), [localBotsByName])

  const state = useMarketplaceState()
  const savedExpertSet = useMemo(() => new Set(savedExpertIds), [savedExpertIds])

  const isExperts = marketplaceTab === 'experts'
  const isSkills = marketplaceTab === 'skills'
  const isPlugins = marketplaceTab === 'plugins'

  const categories = isExperts
    ? COCO_EXPERT_MARKET_CATEGORIES
    : isSkills
      ? COCO_SKILL_MARKET_CATEGORIES
      : COCO_PLUGIN_MARKET_CATEGORIES
  const activeCategory = isExperts ? expertCategory : isSkills ? skillCategory : pluginCategory

  const featuredCollections = useMemo(
    () => COCO_MARKETPLACE_FEATURED_COLLECTIONS.filter((item) => item.tab === marketplaceTab),
    [marketplaceTab]
  )

  const visibleExperts = useMemo(
    () =>
      filterMarketplaceItems(COCO_EXPERT_MARKET_ITEMS, {
        category: expertCategory,
        query,
        installedOnly,
        installedIds: savedExpertSet
      }),
    [expertCategory, installedOnly, query, savedExpertSet]
  )

  const visibleSkills = useMemo(
    () =>
      filterMarketplaceItems(COCO_SKILL_MARKET_ITEMS, {
        category: skillCategory,
        query,
        installedOnly,
        installedIds: state.installedSkillSet
      }),
    [installedOnly, query, skillCategory, state.installedSkillSet]
  )

  const visiblePlugins = useMemo(
    () =>
      filterMarketplaceItems(COCO_PLUGIN_MARKET_ITEMS, {
        category: pluginCategory,
        query,
        installedOnly,
        installedIds: state.installedPluginIds
      }),
    [installedOnly, pluginCategory, query, state.installedPluginIds]
  )

  const visibleCount = isExperts
    ? visibleExperts.length
    : isSkills
      ? visibleSkills.length
      : visiblePlugins.length

  const setActiveCategory = (categoryId: string): void => {
    if (isExperts) {
      setExpertCategory(categoryId)
    } else if (isSkills) {
      setSkillCategory(categoryId)
    } else {
      setPluginCategory(categoryId)
    }
  }

  const handleOpenMcpSettings = (): void => {
    openSettingsTarget({ pane: 'mcp-servers', repoId: null })
    openSettingsPage()
  }

  const handleToggleExpertSave = (expert: CocoExpertMarketItem): void => {
    const exists = savedExpertSet.has(expert.id)
    const next = exists
      ? savedExpertIds.filter((id) => id !== expert.id)
      : [...savedExpertIds, expert.id]
    setSavedExpertIds(next)
    persistSavedExpertIds(next)
    toast.success(exists ? `已移出我的专家：${expert.name}` : `已收藏专家：${expert.name}`)
  }

  const handleCopyExpertPrompt = async (expert: CocoExpertMarketItem): Promise<void> => {
    if (!savedExpertSet.has(expert.id)) {
      const next = [...savedExpertIds, expert.id]
      setSavedExpertIds(next)
      persistSavedExpertIds(next)
    }
    try {
      await navigator.clipboard.writeText(expert.systemPrompt)
      toast.success(`已复制「${expert.name}」指令，可直接粘贴使用`)
    } catch {
      setPreviewExpert(expert)
    }
  }

  const handleCopySkillUsage = async (item: { id: string; name: string }): Promise<void> => {
    const prompt = `请使用「${item.name}」（/${item.id}）技能，严格按其流程与检查清单帮我处理：`
    await navigator.clipboard.writeText(prompt).then(
      () => toast.success(`已复制「${item.name}」调用口令，粘贴到任意对话框即可触发`),
      () => toast.error('复制失败，请检查剪贴板权限')
    )
  }

  const handleCreateExpertBot = async (expert: CocoExpertMarketItem): Promise<void> => {
    const existing = localBotsByName.get(expert.name.trim().toLowerCase())
    if (existing) {
      closeMarketplacePage()
      await openBotHomeTabById({ id: existing.id, hostId: existing.hostId })
      toast.success(`已打开专家 Bot「${existing.name}」`)
      return
    }
    setBusyExpertId(expert.id)
    try {
      const created = await createBot(LOCAL_EXECUTION_HOST_ID, {
        name: expert.name,
        seed: {
          purpose: expert.description,
          does: expert.systemPrompt
        }
      })
      if (!savedExpertSet.has(expert.id)) {
        const next = [...savedExpertIds, expert.id]
        setSavedExpertIds(next)
        persistSavedExpertIds(next)
      }
      closeMarketplacePage()
      await openBotHomeTabById({ id: created.id, hostId: created.hostId })
      toast.success(`已创建专家 Bot「${created.name}」并加入左侧 Bots`)
    } catch (error) {
      toast.error(`创建专家 Bot 失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusyExpertId(null)
    }
  }

  const tabs: readonly { id: MarketplaceTab; label: string; icon: typeof Bot }[] = [
    { id: 'experts', label: '专家', icon: Bot },
    { id: 'skills', label: '技能', icon: Sparkles },
    { id: 'plugins', label: '连接器', icon: Blocks }
  ]

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-card/80 px-6 py-3">
        <div className="flex items-center gap-6">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const active = marketplaceTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMarketplaceTab(tab.id)
                  setQuery('')
                }}
                className={cn(
                  'relative flex items-center gap-1.5 pb-1 text-sm font-semibold transition-colors',
                  active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{tab.label}</span>
                {active ? (
                  <span className="absolute inset-x-0 -bottom-3 h-0.5 rounded-full bg-primary" />
                ) : null}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-8 w-56 items-center gap-1.5 rounded-md border border-input bg-card/60 px-2.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                isExperts
                  ? '搜索专家角色或场景…'
                  : isSkills
                    ? '搜索开源技能 Skills…'
                    : '搜索 MCP 连接器或工具…'
              }
              className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery('')}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>

          <Button
            type="button"
            variant={installedOnly ? 'secondary' : 'outline'}
            size="xs"
            onClick={() => setInstalledOnly((prev) => !prev)}
          >
            {isExperts ? <BookmarkCheck className="size-3" /> : <Check className="size-3" />}
            {isExperts ? '我的专家' : isSkills ? '已安装' : '已连接'}
          </Button>

          {isSkills ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setGithubImportOpen(true)}
            >
              <FolderGit2 className="size-3" />
              从 GitHub 导入
            </Button>
          ) : null}

          {isPlugins ? (
            <>
              <Button type="button" variant="outline" size="xs" onClick={handleOpenMcpSettings}>
                <Settings2 className="size-3" />
                管理
              </Button>
              <Button type="button" variant="outline" size="xs" onClick={handleOpenMcpSettings}>
                <Plus className="size-3" />
                添加
              </Button>
            </>
          ) : null}

          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label="关闭能力中心"
            onClick={closeMarketplacePage}
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek px-6 py-5">
        <div className="mx-auto max-w-6xl space-y-6">
          {!query.trim() && !installedOnly ? (
            <MarketplaceFeaturedRow
              collections={featuredCollections}
              onSelectCategory={setActiveCategory}
              onSelectQuickQuery={(quickQuery) => {
                setActiveCategory('all')
                setQuery(quickQuery)
              }}
            />
          ) : null}

          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/65 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {categories.map((category) => {
                  const selected = activeCategory === category.id
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => setActiveCategory(category.id)}
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                        selected
                          ? 'bg-secondary text-secondary-foreground'
                          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                      )}
                    >
                      {category.label}
                    </button>
                  )
                })}
              </div>
              <span className="text-xs text-muted-foreground">共 {visibleCount} 项</span>
            </div>

            {isExperts ? (
              <MarketplaceExpertGrid
                items={visibleExperts}
                createdBotNames={createdBotNames}
                busyExpertId={busyExpertId}
                onPreview={setPreviewExpert}
                onCopyPrompt={(item) => void handleCopyExpertPrompt(item)}
                onCreateBot={(item) => void handleCreateExpertBot(item)}
              />
            ) : isPlugins ? (
              <MarketplacePluginGrid
                items={visiblePlugins}
                installedPluginIds={state.installedPluginIds}
                busyId={state.busyId}
                onAction={(item) => void state.handlePluginAction(item)}
              />
            ) : (
              <MarketplaceSkillGrid
                items={visibleSkills}
                installedSkillSet={state.installedSkillSet}
                busyId={state.busyId}
                onPreview={(item) => void state.openSkillPreview(item)}
                onCopyUsage={(item) => void handleCopySkillUsage(item)}
                onAction={(item) => void state.handleSkillAction(item)}
              />
            )}

            {visibleCount === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/70 py-14 text-center">
                <p className="text-sm font-medium text-foreground">没有找到匹配的能力项</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  试试切换分类、清空搜索词，或关闭「仅看已收藏/已装」筛选。
                </p>
              </div>
            ) : null}
          </section>
        </div>
      </div>

      <ExpertPreviewModal
        expert={previewExpert}
        saved={previewExpert !== null && savedExpertSet.has(previewExpert.id)}
        hasBot={
          previewExpert !== null && createdBotNames.has(previewExpert.name.trim().toLowerCase())
        }
        busy={previewExpert !== null && busyExpertId === previewExpert.id}
        onClose={() => setPreviewExpert(null)}
        onToggleSave={handleToggleExpertSave}
        onCopyPrompt={(item) => void handleCopyExpertPrompt(item)}
        onCreateBot={(item) => void handleCreateExpertBot(item)}
      />

      <PluginConnectDialog
        item={state.connectTarget}
        busy={state.connectTarget !== null && state.busyId === state.connectTarget.id}
        onClose={() => state.setConnectTarget(null)}
        onSubmit={state.installPlugin}
      />

      <SkillPreviewDialog
        item={state.previewState.item}
        loading={state.previewState.loading}
        content={state.previewState.content}
        error={state.previewState.error}
        onClose={state.closePreview}
      />

      <CocoGithubSkillImportDialog
        open={githubImportOpen}
        installedSkillSet={state.installedSkillSet}
        onClose={() => setGithubImportOpen(false)}
        onInstalled={state.refresh}
      />
    </div>
  )
}
