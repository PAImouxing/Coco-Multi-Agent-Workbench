import { Copy, ExternalLink, Eye, Loader2 } from 'lucide-react'
import type {
  CocoPluginMarketItem,
  CocoSkillMarketItem
} from '../../../../shared/marketplace/coco-marketplace-catalog'
import { Button } from '@/components/ui/button'
import { MarketplaceItemIcon } from './MarketplaceIcons'

type MarketplacePluginGridProps = {
  items: readonly CocoPluginMarketItem[]
  installedPluginIds: ReadonlySet<string>
  busyId: string | null
  onAction: (item: CocoPluginMarketItem) => void
}

export function MarketplacePluginGrid({
  items,
  installedPluginIds,
  busyId,
  onAction
}: MarketplacePluginGridProps): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => {
        const connected = installedPluginIds.has(item.id.toLowerCase())
        const isBusy = busyId === item.id
        return (
          <div
            key={item.id}
            className="flex items-start gap-3 rounded-xl border border-border/65 bg-card/75 p-4 transition-colors hover:border-border"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-muted/45">
              <MarketplaceItemIcon iconKey={item.iconKey} />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-foreground">{item.name}</span>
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
                <span className="truncate">{item.sourceLabel}</span>
                <button
                  type="button"
                  onClick={() => window.open(item.repoUrl, '_blank', 'noopener,noreferrer')}
                  className="inline-flex shrink-0 items-center gap-0.5 hover:text-foreground"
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
              onClick={() => onAction(item)}
            >
              {isBusy ? <Loader2 className="size-3 animate-spin" /> : null}
              {connected ? '已连接' : '连接'}
            </Button>
          </div>
        )
      })}
    </div>
  )
}

type MarketplaceSkillGridProps = {
  items: readonly CocoSkillMarketItem[]
  installedSkillSet: ReadonlySet<string>
  busyId: string | null
  onPreview: (item: CocoSkillMarketItem) => void
  onCopyUsage: (item: CocoSkillMarketItem) => void
  onAction: (item: CocoSkillMarketItem) => void
}

export function MarketplaceSkillGrid({
  items,
  installedSkillSet,
  busyId,
  onPreview,
  onCopyUsage,
  onAction
}: MarketplaceSkillGridProps): React.JSX.Element {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border/50 bg-card/55 px-3.5 py-2 text-xs text-muted-foreground">
        安装后自动写入 <code className="font-mono text-foreground">~/.agents/skills</code>{' '}
        并同步至本机 Claude / Codex /
        Gemini；在任意对话直接描述任务即可自动匹配，或点已安装卡片「口令」一键复制调用。
      </div>
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => {
          const installed = installedSkillSet.has(item.id)
          const isBusy = busyId === item.id
          return (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-border/65 bg-card/75 p-4 transition-colors hover:border-border"
            >
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-muted/45">
                  <MarketplaceItemIcon iconKey={item.iconKey} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-foreground">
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
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border/45 pt-2.5">
                <div className="flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate">{item.sourceRepo}</span>
                  <button
                    type="button"
                    onClick={() => onPreview(item)}
                    className="inline-flex shrink-0 items-center gap-0.5 hover:text-foreground"
                  >
                    <Eye className="size-3" />
                    预览
                  </button>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {installed ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="shrink-0"
                      onClick={() => onCopyUsage(item)}
                      title="复制调用口令，粘贴到任意对话中即可触发"
                    >
                      <Copy className="size-3" />
                      口令
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant={installed ? 'secondary' : 'outline'}
                    size="xs"
                    className="shrink-0"
                    disabled={isBusy}
                    onClick={() => onAction(item)}
                  >
                    {isBusy ? <Loader2 className="size-3 animate-spin" /> : null}
                    {installed ? '已安装' : '安装'}
                  </Button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
