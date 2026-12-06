import { Bot, Copy, Eye, MessageSquare, X } from 'lucide-react'
import type { CocoExpertMarketItem } from '../../../../shared/marketplace/coco-marketplace-catalog'
import { Button } from '@/components/ui/button'
import { MarketplaceItemIcon } from './MarketplaceIcons'

type MarketplaceExpertGridProps = {
  items: readonly CocoExpertMarketItem[]
  createdBotNames: ReadonlySet<string>
  busyExpertId: string | null
  onPreview: (item: CocoExpertMarketItem) => void
  onCopyPrompt: (item: CocoExpertMarketItem) => void
  onCreateBot: (item: CocoExpertMarketItem) => void
}

export function MarketplaceExpertGrid({
  items,
  createdBotNames,
  busyExpertId,
  onPreview,
  onCopyPrompt,
  onCreateBot
}: MarketplaceExpertGridProps): React.JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => {
        const hasBot = createdBotNames.has(item.name.trim().toLowerCase())
        const busy = busyExpertId === item.id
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

            <div className="flex flex-wrap items-center gap-1.5">
              {item.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-muted/60 px-2 py-0.5 text-[11px] text-muted-foreground"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border/45 pt-2.5">
              <span className="truncate text-[11px] text-muted-foreground">{item.roleLabel}</span>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="xs"
                  onClick={() => onPreview(item)}
                >
                  <Eye className="size-3" />
                  查看
                </Button>
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="xs"
                  aria-label={`复制 ${item.name} 指令`}
                  onClick={() => onCopyPrompt(item)}
                >
                  <Copy className="size-3" />
                </Button>
                <Button
                  type="button"
                  variant={hasBot ? 'secondary' : 'outline'}
                  size="xs"
                  disabled={busy}
                  onClick={() => onCreateBot(item)}
                >
                  {hasBot ? <MessageSquare className="size-3" /> : <Bot className="size-3" />}
                  {busy ? '创建中…' : hasBot ? '打开对话' : '创建 Bot'}
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

type ExpertPreviewModalProps = {
  expert: CocoExpertMarketItem | null
  saved: boolean
  hasBot: boolean
  busy: boolean
  onClose: () => void
  onToggleSave: (expert: CocoExpertMarketItem) => void
  onCopyPrompt: (expert: CocoExpertMarketItem) => void
  onCreateBot: (expert: CocoExpertMarketItem) => void
}

export function ExpertPreviewModal({
  expert,
  saved,
  hasBot,
  busy,
  onClose,
  onToggleSave,
  onCopyPrompt,
  onCreateBot
}: ExpertPreviewModalProps): React.JSX.Element | null {
  if (!expert) {
    return null
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/50">
              <MarketplaceItemIcon iconKey={expert.iconKey} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">{expert.name}</h3>
              <p className="text-xs text-muted-foreground">{expert.roleLabel}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label="关闭专家详情"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{expert.description}</p>
        <div className="mt-3 rounded-lg border border-border/70 bg-muted/35 p-3 font-mono text-xs leading-relaxed text-foreground">
          {expert.systemPrompt}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onToggleSave(expert)}>
            {saved ? '取消收藏' : '收藏'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onCopyPrompt(expert)
            }}
          >
            <Copy className="size-3.5" />
            复制指令
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => {
              onCreateBot(expert)
              onClose()
            }}
          >
            {hasBot ? <MessageSquare className="size-3.5" /> : <Bot className="size-3.5" />}
            {busy ? '创建中…' : hasBot ? '打开该 Bot 对话' : '一键创建为 Bot'}
          </Button>
        </div>
      </div>
    </div>
  )
}
