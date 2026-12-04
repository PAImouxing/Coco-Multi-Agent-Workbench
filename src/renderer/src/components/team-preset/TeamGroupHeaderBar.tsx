import {
  Check,
  Copy,
  Download,
  Loader2,
  MessagesSquare,
  Rocket,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { MultiModelTeamGroup } from '../../../../shared/orchestration/multi-model-team-groups'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

type TeamGroupHeaderBarProps = {
  group: MultiModelTeamGroup
  isSynced: boolean
  isDirty: boolean
  hasLegacyGlobalSkill: boolean
  busy: boolean
  onRename: (name: string) => void
  onCopyLaunchPrompt: () => void
  onExportTemplate: () => void
  onOpenImport: () => void
  onCleanLegacySkill: () => void
  onRemoveSkill: () => void
  onApplyAndSync: () => void
  onLaunchCollaboration: () => void
  onOpenNativeRoom: () => void
  onClose: () => void
}

export function TeamGroupHeaderBar({
  group,
  isSynced,
  isDirty,
  hasLegacyGlobalSkill,
  busy,
  onRename,
  onCopyLaunchPrompt,
  onExportTemplate,
  onOpenImport,
  onCleanLegacySkill,
  onRemoveSkill,
  onApplyAndSync,
  onLaunchCollaboration,
  onOpenNativeRoom,
  onClose
}: TeamGroupHeaderBarProps): React.JSX.Element {
  const syncLabel = isDirty
    ? '有未同步改动'
    : isSynced
      ? group.projectDir
        ? '项目级隔离已同步'
        : '全局已同步'
      : '未同步'

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 px-5 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <Input
          variant="name"
          value={group.name}
          onChange={(e) => onRename(e.target.value)}
          aria-label="当前群组名称"
          className="h-7 w-48"
        />
        <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
          /{group.skillId}
        </span>
        <span
          className={
            isDirty
              ? 'rounded bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary'
              : 'rounded bg-muted px-2 py-0.5 text-[11px] text-muted-foreground'
          }
        >
          {syncLabel}
        </span>
        {hasLegacyGlobalSkill ? (
          <Button
            type="button"
            variant="ghost-muted-destructive"
            size="xs-compact"
            disabled={busy}
            onClick={onCleanLegacySkill}
            title="检测到旧版全局单团队技能 coco-multi-model-team，建议清理以防与多群规则冲突"
          >
            清理旧版冲突技能
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="button" variant="outline" size="xs" onClick={onCopyLaunchPrompt}>
          <Copy className="size-3" />
          复制启动口令
        </Button>
        <Button type="button" variant="outline" size="xs" onClick={onExportTemplate}>
          <Download className="size-3" />
          导出模板
        </Button>
        <Button type="button" variant="outline" size="xs" onClick={onOpenImport}>
          <Upload className="size-3" />
          导入
        </Button>
        {isSynced ? (
          <Button
            type="button"
            variant="ghost-muted-destructive"
            size="xs"
            disabled={busy}
            onClick={onRemoveSkill}
          >
            <Trash2 className="size-3" />
            移除技能
          </Button>
        ) : null}
        <Button
          type="button"
          variant={isDirty ? 'secondary' : 'outline'}
          size="xs"
          disabled={busy}
          onClick={onApplyAndSync}
        >
          {busy ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
          应用并同步本群
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={onLaunchCollaboration}
          title="用总指挥模型在单会话中发起本群协作（口令预填至输入框）"
        >
          <Rocket className="size-3" />
          单会话发起
        </Button>
        <Button
          type="button"
          variant="default"
          size="xs"
          disabled={busy}
          onClick={onOpenNativeRoom}
          title="同步并物化为原生多 Bot 群聊房间，支持多模型同群 @点名与接力"
        >
          <MessagesSquare className="size-3" />
          进入真实群聊
        </Button>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label="关闭多模型协同"
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
    </header>
  )
}

export function TeamGroupImportDialog({
  open,
  onOpenChange,
  value,
  onChange,
  onConfirm
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string
  onChange: (value: string) => void
  onConfirm: () => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>导入群配置模板（JSON）</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={8}
            placeholder="在此粘贴导出的群配置模板 JSON…"
            className="w-full rounded-md border border-border/70 bg-background p-2.5 font-mono text-xs text-foreground outline-none focus:border-foreground/40"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="xs" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="button" variant="default" size="xs" onClick={onConfirm}>
              导入为新群组
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
