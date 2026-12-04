import { useMemo, useState } from 'react'
import { Check, ExternalLink, Eye, Loader2, Search, Settings2, X } from 'lucide-react'
import {
  COCO_PLUGIN_MARKET_CATEGORIES,
  COCO_PLUGIN_MARKET_ITEMS,
  COCO_SKILL_MARKET_CATEGORIES,
  COCO_SKILL_MARKET_ITEMS,
  filterMarketplaceItems
} from '../../../../shared/marketplace/coco-marketplace-catalog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { MarketplaceItemIcon } from './MarketplaceIcons'
import { PluginConnectDialog } from './PluginConnectDialog'
import { SkillPreviewDialog } from './SkillPreviewDialog'
import { useMarketplaceState } from './use-marketplace-state'

export default function MarketplacePage(): React.JSX.Element {
  const marketplaceTab = useAppStore((state) => state.marketplaceTab)
  const setMarketplaceTab = useAppStore((state) => state.setMarketplaceTab)
  const closeMarketplacePage = useAppStore((state) => state.closeMarketplacePage)
  const openSettingsTarget = useAppStore((state) => state.openSettingsTarget)
  const openSettingsPage = useAppStore((state) => state.openSettingsPage)

  const [pluginCategory, setPluginCategory] = useState('all')
  const [skillCategory, setSkillCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [installedOnly, setInstalledOnly] = useState(false)

  const state = useMarketplaceState()
  const isPlugins = marketplaceTab === 'plugins'
  const categories = isPlugins ? COCO_PLUGIN_MARKET_CATEGORIES : COCO_SKILL_MARKET_CATEGORIES
  const activeCategory = isPlugins ? pluginCategory : skillCategory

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

  const handleOpenMcpSettings = (): void => {
    openSettingsTarget({ pane: 'mcp-servers', repoId: null })
    openSettingsPage()
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/60 px-6 py-3.5">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setMarketplaceTab('plugins')}
            className={cn(
              'relative pb-1 text-sm font-semibold transition-colors',
              isPlugins ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            插件市场
            {isPlugins ? (
              <span className="absolute inset-x-0 -bottom-3.5 h-0.5 rounded-full bg-foreground" />
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setMarketplaceTab('skills')}
            className={cn(
              'relative pb-1 text-sm font-semibold transition-colors',
              !isPlugins ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Skill 市场
            {!isPlugins ? (
              <span className="absolute inset-x-0 -bottom-3.5 h-0.5 rounded-full bg-foreground" />
            ) : null}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex h-8 w-56 items-center gap-1.5 rounded-md border border-input bg-background px-2.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={isPlugins ? '搜索插件、MCP 或场景…' : '搜索 GitHub Skills…'}
              className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <Button
            type="button"
            variant={installedOnly ? 'secondary' : 'outline'}
            size="xs"
            onClick={() => setInstalledOnly((prev) => !prev)}
          >
            <Check className="size-3" />
            {isPlugins ? '已连接' : '已安装'}
          </Button>
          {isPlugins ? (
            <Button type="button" variant="outline" size="xs" onClick={handleOpenMcpSettings}>
              <Settings2 className="size-3" />
              管理
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label="关闭市场"
            onClick={closeMarketplacePage}
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek px-6 py-5">
        <div className="mx-auto max-w-6xl space-y-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((category) => {
              const selected = activeCategory === category.id
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() =>
                    isPlugins ? setPluginCategory(category.id) : setSkillCategory(category.id)
                  }
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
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

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              {isPlugins
                ? '精选 MCP 插件（直接接入 Coco 代理）'
                : 'GitHub 高星开源 Skills（一键装至 ~/.agents/skills）'}
            </h2>
            <span className="text-xs text-muted-foreground">
              共 {isPlugins ? visiblePlugins.length : visibleSkills.length} 项
            </span>
          </div>

          {isPlugins ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visiblePlugins.map((item) => {
                const connected = state.installedPluginIds.has(item.id.toLowerCase())
                const isBusy = state.busyId === item.id
                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 rounded-lg border border-border/60 bg-card/70 p-3.5 transition-colors hover:border-border hover:bg-accent/20"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-muted/40">
                      <MarketplaceItemIcon iconKey={item.iconKey} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {item.name}
                        </span>
                        {item.badge ? (
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {item.badge}
                          </span>
                        ) : null}
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                      <div className="flex items-center gap-2 pt-0.5 text-[11px] text-muted-foreground">
                        <span>{item.sourceLabel}</span>
                        <button
                          type="button"
                          onClick={() => window.open(item.repoUrl, '_blank', 'noopener,noreferrer')}
                          className="inline-flex items-center gap-0.5 hover:text-foreground"
                        >
                          <ExternalLink className="size-3" />
                          源码
                        </button>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant={connected ? 'secondary' : 'outline'}
                      size="xs"
                      className="shrink-0"
                      disabled={isBusy}
                      onClick={() => void state.handlePluginAction(item)}
                    >
                      {isBusy ? <Loader2 className="size-3 animate-spin" /> : null}
                      {connected ? '已连接' : '连接'}
                    </Button>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visibleSkills.map((item) => {
                const installed = state.installedSkillSet.has(item.id)
                const isBusy = state.busyId === item.id
                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 rounded-lg border border-border/60 bg-card/70 p-3.5 transition-colors hover:border-border hover:bg-accent/20"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-muted/40">
                      <MarketplaceItemIcon iconKey={item.iconKey} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {item.name}
                        </span>
                        {item.badge ? (
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {item.badge}
                          </span>
                        ) : null}
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                      <div className="flex items-center gap-2.5 pt-0.5 text-[11px] text-muted-foreground">
                        <span className="truncate">{item.sourceRepo}</span>
                        <button
                          type="button"
                          onClick={() => void state.openSkillPreview(item)}
                          className="inline-flex shrink-0 items-center gap-0.5 hover:text-foreground"
                        >
                          <Eye className="size-3" />
                          预览
                        </button>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant={installed ? 'secondary' : 'outline'}
                      size="xs"
                      className="shrink-0"
                      disabled={isBusy}
                      onClick={() => void state.handleSkillAction(item)}
                    >
                      {isBusy ? <Loader2 className="size-3 animate-spin" /> : null}
                      {installed ? '已安装' : '安装'}
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <PluginConnectDialog
        item={state.connectTarget}
        busy={state.busyId !== null}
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
    </div>
  )
}
