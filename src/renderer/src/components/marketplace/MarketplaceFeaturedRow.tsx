import { ChevronRight } from 'lucide-react'
import type { MarketplaceFeaturedCollection } from '../../../../shared/marketplace/coco-marketplace-catalog'
import { cn } from '@/lib/class-names'
import { MarketplaceItemIcon } from './MarketplaceIcons'

type MarketplaceFeaturedRowProps = {
  collections: readonly MarketplaceFeaturedCollection[]
  onSelectCategory: (categoryId: string) => void
  onSelectQuickQuery: (query: string) => void
}

export function MarketplaceFeaturedRow({
  collections,
  onSelectCategory,
  onSelectQuickQuery
}: MarketplaceFeaturedRowProps): React.JSX.Element | null {
  if (collections.length === 0) {
    return null
  }
  return (
    <section className="space-y-2.5">
      <div
        className={cn(
          'grid grid-cols-1 gap-3 md:grid-cols-2',
          collections.length >= 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
        )}
      >
        {collections.map((collection) => (
          <div
            key={collection.id}
            className="flex flex-col justify-between rounded-xl border border-border/70 bg-card/75 p-4 transition-colors hover:border-border"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectCategory(collection.categoryId)}
                  className="text-left text-sm font-semibold text-foreground hover:text-primary"
                >
                  {collection.title}
                </button>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/45">
                  <MarketplaceItemIcon iconKey={collection.iconKey} />
                </div>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{collection.subtitle}</p>
            </div>
            <div className="mt-3 space-y-1 border-t border-border/50 pt-2.5">
              {collection.quickItems.map((quick) => (
                <button
                  key={quick.label}
                  type="button"
                  onClick={() => onSelectQuickQuery(quick.query)}
                  className="flex w-full items-center justify-between rounded px-1 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                >
                  <span className="truncate">{quick.label}</span>
                  <ChevronRight className="size-3 shrink-0 opacity-60" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
