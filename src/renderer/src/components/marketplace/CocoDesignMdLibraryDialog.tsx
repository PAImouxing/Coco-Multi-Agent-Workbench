import { useEffect, useMemo, useState } from 'react'
import { Copy, FolderDown, Loader2, Palette, Search } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AWESOME_DESIGN_MD_ITEMS,
  type AwesomeDesignMdItem
} from '../../../../shared/marketplace/awesome-design-md-catalog'

type CocoDesignMdLibraryDialogProps = {
  open: boolean
  onClose: () => void
}

const GROUPS: readonly { id: 'all' | AwesomeDesignMdItem['group']; label: string }[] = [
  { id: 'all', label: '全部 134' },
  { id: 'workbench', label: '开发工作台' },
  { id: 'ai', label: 'AI 原生' },
  { id: 'consumer', label: '消费级大厂' }
]

export function CocoDesignMdLibraryDialog({
  open,
  onClose
}: CocoDesignMdLibraryDialogProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<'all' | AwesomeDesignMdItem['group']>('all')
  const [selectedSlug, setSelectedSlug] = useState('linear.app')
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [previewText, setPreviewText] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return AWESOME_DESIGN_MD_ITEMS.filter((item) => {
      if (group !== 'all' && item.group !== group) {
        return false
      }
      if (!q) {
        return true
      }
      return item.slug.toLowerCase().includes(q) || item.label.toLowerCase().includes(q)
    })
  }, [group, query])

  useEffect(() => {
    if (!open || !selectedSlug) {
      return
    }
    let cancelled = false
    setLoading(true)
    setPreviewError(null)
    void window.api.skills
      .marketplacePreviewDesignMd(selectedSlug)
      .then((res) => {
        if (cancelled) {
          return
        }
        if (res.ok) {
          setPreviewText(res.content)
        } else {
          setPreviewText(null)
          setPreviewError(res.error)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setPreviewText(null)
          setPreviewError(`拉取失败：${String(error)}`)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [open, selectedSlug])

  const handleCopy = async (): Promise<void> => {
    if (!previewText) {
      return
    }
    try {
      await navigator.clipboard.writeText(previewText)
      toast.success(`已复制 ${selectedSlug} 的 DESIGN.md，可直接粘贴给 AI 或保存到项目根目录`)
    } catch {
      toast.error('复制到剪贴板失败')
    }
  }

  const handleApplyToProject = async (): Promise<void> => {
    setApplying(true)
    try {
      const pickedDir = await window.api.skills.teamGroupPickProjectDir()
      if (!pickedDir) {
        return
      }
      const res = await window.api.skills.marketplaceApplyDesignMd({
        slug: selectedSlug,
        projectDir: pickedDir
      })
      if (res.ok) {
        toast.success(`已将 ${res.slug} 写入 ${res.targetPath}`)
      } else {
        toast.error(res.error)
      }
    } finally {
      setApplying(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !applying) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            <span className="inline-flex items-center gap-2">
              <Palette className="size-4 text-primary" />
              DESIGN.md 大厂设计规范库（VoltAgent · 134 套 MIT 开源）
            </span>
          </DialogTitle>
          <DialogDescription>
            选择任意大厂设计语言，在线预览并一键写入项目根目录 DESIGN.md，让 Coco 里的 AI
            严格按该风格生成 UI。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-48 flex-1 items-center gap-1.5 rounded-md border border-input bg-card/60 px-2.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索品牌（如 linear / raycast / cursor / apple / stripe）…"
              className="h-8 w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1">
            {GROUPS.map((item) => (
              <Button
                key={item.id}
                type="button"
                size="xs"
                variant={group === item.id ? 'secondary' : 'outline'}
                onClick={() => setGroup(item.id)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-4 max-h-80 space-y-1 overflow-y-auto scrollbar-sleek rounded-md border border-border p-1.5">
            {filtered.map((item) => {
              const active = item.slug === selectedSlug
              return (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => setSelectedSlug(item.slug)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-primary/15 font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  <span className="truncate font-mono text-3xs opacity-70">{item.slug}</span>
                </button>
              )
            })}
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">无匹配品牌</p>
            ) : null}
          </div>

          <div className="col-span-8 flex max-h-80 flex-col rounded-md border border-border bg-muted/20">
            <div className="flex items-center justify-between border-b border-border px-3 py-1.5 text-xs">
              <span className="font-mono font-medium text-foreground">
                {selectedSlug}/DESIGN.md
              </span>
              <Badge variant="outline">MIT</Badge>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek p-3">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  正在加载 {selectedSlug}/DESIGN.md…
                </div>
              ) : previewError ? (
                <p className="text-xs text-destructive">{previewError}</p>
              ) : (
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground">
                  {previewText ?? ''}
                </pre>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            关闭
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!previewText || loading}
            onClick={() => void handleCopy()}
          >
            <Copy className="size-3.5" />
            复制 DESIGN.md
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!previewText || loading || applying}
            onClick={() => void handleApplyToProject()}
          >
            {applying ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <FolderDown className="size-3.5" />
            )}
            写入项目根目录
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
