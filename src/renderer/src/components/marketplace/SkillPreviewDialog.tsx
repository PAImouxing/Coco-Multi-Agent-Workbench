import { ExternalLink, Loader2 } from 'lucide-react'
import type { CocoSkillMarketItem } from '../../../../shared/marketplace/coco-marketplace-catalog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type SkillPreviewDialogProps = {
  item: CocoSkillMarketItem | null
  loading: boolean
  content: string | null
  error: string | null
  onClose: () => void
}

export function SkillPreviewDialog({
  item,
  loading,
  content,
  error,
  onClose
}: SkillPreviewDialogProps): React.JSX.Element {
  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? `${item.name} (${item.id})` : 'Skill 预览'}</DialogTitle>
        </DialogHeader>
        {item ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>来源仓库：{item.sourceRepo}</span>
              <Button
                type="button"
                variant="ghost-muted"
                size="xs"
                onClick={() => window.open(item.repoUrl, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink className="size-3" />
                GitHub 源码
              </Button>
            </div>
            <div className="max-h-[55vh] overflow-y-auto scrollbar-sleek rounded-md border border-border/60 bg-muted/20 p-3">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  <span>正在加载 SKILL.md…</span>
                </div>
              ) : error ? (
                <p className="text-xs text-destructive">{error}</p>
              ) : (
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground/90">
                  {content}
                </pre>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
