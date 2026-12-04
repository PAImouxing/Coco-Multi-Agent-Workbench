import { useState } from 'react'
import { Bot, Hash, Pencil, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { useBots } from '@/lib/bot-catalog'
import type {
  MultiModelTeamGroup,
  TeamBotEmployee
} from '../../../../shared/orchestration/multi-model-team-groups'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'

type TeamGroupLeftPanelProps = {
  groups: readonly MultiModelTeamGroup[]
  activeGroup: MultiModelTeamGroup
  employees: readonly TeamBotEmployee[]
  syncedSkillIds: ReadonlySet<string>
  onSelectGroup: (groupId: string) => void
  onOpenCreateGroup: () => void
  onDeleteGroup: (group: MultiModelTeamGroup) => void
  onToggleEmployeeInGroup: (employeeId: string, inGroup: boolean) => void
  onOpenNewEmployee: () => void
  onEditEmployee: (employee: TeamBotEmployee) => void
  onDeleteEmployee: (employee: TeamBotEmployee) => void
  onPullNativeBot: (nativeBot: { id: string; name: string; agent?: string }) => void
}

export function TeamGroupLeftPanel({
  groups,
  activeGroup,
  employees,
  syncedSkillIds,
  onSelectGroup,
  onOpenCreateGroup,
  onDeleteGroup,
  onToggleEmployeeInGroup,
  onOpenNewEmployee,
  onEditEmployee,
  onDeleteEmployee,
  onPullNativeBot
}: TeamGroupLeftPanelProps): React.JSX.Element {
  const nativeBots = useBots()
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null)
  const memberSet = new Set(activeGroup.memberEmployeeIds)
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]))
  const activeGroupEmployees = employees.filter(
    (e) => e.ownerGroupId === activeGroup.id || memberSet.has(e.id)
  )
  const otherEmployees = employees.filter(
    (e) => e.ownerGroupId !== activeGroup.id && !memberSet.has(e.id)
  )
  const globalSyncedCount = groups.filter(
    (g) => !g.projectDir && syncedSkillIds.has(g.skillId)
  ).length
  const linkedNativeIds = new Set(
    employees.map((e) => e.nativeBotId).filter((id): id is string => Boolean(id))
  )
  const unlinkedNativeBots = nativeBots.filter((bot) => !linkedNativeIds.has(bot.id))

  const renderEmployeeCard = (emp: TeamBotEmployee): React.JSX.Element => {
    const inGroup = memberSet.has(emp.id)
    const ownerName =
      emp.ownerGroupId && emp.ownerGroupId !== activeGroup.id
        ? groupNameById.get(emp.ownerGroupId)
        : null
    return (
      <div
        key={emp.id}
        className="rounded-md border border-border/60 bg-background/70 p-2 transition-colors hover:border-border"
      >
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <Bot className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate text-xs font-medium text-foreground">{emp.name}</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {emp.roleTitle} · {emp.agentId} · {emp.readOnly ? '只读' : '可写'}
              {ownerName ? ` · 属 ${ownerName}` : ''}
            </div>
          </div>
          <Button
            type="button"
            variant={inGroup ? 'secondary' : 'outline'}
            size="xs-compact"
            className="shrink-0"
            onClick={() => onToggleEmployeeInGroup(emp.id, !inGroup)}
            title={inGroup ? '从当前群移出（不影响其他群）' : '拉入当前群组'}
          >
            {inGroup ? (
              <>
                <UserMinus className="size-2.5" />
                在群
              </>
            ) : (
              <>
                <UserPlus className="size-2.5" />
                拉入
              </>
            )}
          </Button>
        </div>
        <div className="mt-1.5 flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => onEditEmployee(emp)}
            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Pencil className="size-2.5" />
            编辑
          </button>
          {confirmDeleteKey === `emp:${emp.id}` ? (
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteKey(null)
                onDeleteEmployee(emp)
              }}
              onBlur={() => setConfirmDeleteKey(null)}
              className="inline-flex items-center gap-0.5 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive"
            >
              确认永久删?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteKey(`emp:${emp.id}`)}
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-destructive"
            >
              <Trash2 className="size-2.5" />
              删除
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-border/60 bg-card/30">
      <div className="flex shrink-0 items-center justify-between border-b border-border/50 px-3 py-2.5">
        <span className="text-[11px] font-semibold text-muted-foreground">
          协同群组（{groups.length}）
        </span>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label="新建协同群组"
          title="新建多模型协同群组"
          onClick={onOpenCreateGroup}
        >
          <Plus className="size-3.5" />
        </Button>
      </div>

      <div className="max-h-56 shrink-0 space-y-1 overflow-y-auto scrollbar-sleek border-b border-border/50 p-2">
        {groups.map((group) => {
          const isActive = group.id === activeGroup.id
          const isSynced = syncedSkillIds.has(group.skillId)
          return (
            <div
              key={group.id}
              className={cn(
                'group flex items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors',
                isActive
                  ? 'bg-accent text-accent-foreground font-medium'
                  : 'text-foreground/80 hover:bg-accent/50'
              )}
            >
              <button
                type="button"
                onClick={() => onSelectGroup(group.id)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                <Hash className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{group.name}</span>
              </button>
              <span className="shrink-0 rounded bg-muted/70 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                {group.memberEmployeeIds.length}
              </span>
              {isSynced ? (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-primary"
                  title="已同步到本机代理技能目录"
                />
              ) : null}
              {groups.length > 1 ? (
                confirmDeleteKey === `grp:${group.id}` ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteKey(null)
                      onDeleteGroup(group)
                    }}
                    onBlur={() => setConfirmDeleteKey(null)}
                    className="shrink-0 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive"
                  >
                    确认删?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteKey(`grp:${group.id}`)}
                    aria-label={`删除群组 ${group.name}`}
                    title="删除群组（保留磁盘记忆文件）"
                    className="hidden shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive group-hover:inline-flex"
                  >
                    <Trash2 className="size-3" />
                  </button>
                )
              ) : null}
            </div>
          )
        })}
        {globalSyncedCount > 1 ? (
          <div className="mt-1.5 rounded bg-muted/60 px-2 py-1 text-[10px] leading-snug text-muted-foreground">
            当前有 {globalSyncedCount} 个未绑目录的群同步在全局，建议绑定项目目录实现物理防串群。
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-between border-b border-border/50 px-3 py-2.5">
        <span className="text-[11px] font-semibold text-muted-foreground">
          本群员工（{activeGroupEmployees.length}）
        </span>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label="新建 Bot 员工"
          title="新建专属 Bot 员工"
          onClick={onOpenNewEmployee}
        >
          <Plus className="size-3.5" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto scrollbar-sleek p-2 pb-6">
        {activeGroupEmployees.map(renderEmployeeCard)}

        {otherEmployees.length > 0 ? (
          <div className="pt-2">
            <div className="px-1 pb-1 text-[10px] font-medium text-muted-foreground">
              公共 / 其他群员工（{otherEmployees.length}）
            </div>
            <div className="space-y-1.5">{otherEmployees.map(renderEmployeeCard)}</div>
          </div>
        ) : null}

        {unlinkedNativeBots.length > 0 ? (
          <div className="pt-2">
            <div className="px-1 pb-1 text-[10px] font-medium text-muted-foreground">
              Coco 原生 Bots（一键拉入）
            </div>
            <div className="space-y-1">
              {unlinkedNativeBots.map((bot) => (
                <div
                  key={bot.id}
                  className="flex items-center justify-between gap-1.5 rounded-md border border-dashed border-border/60 px-2 py-1.5"
                >
                  <span className="truncate text-[11px] text-foreground/85">{bot.name}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs-compact"
                    className="shrink-0"
                    onClick={() =>
                      onPullNativeBot({ id: bot.id, name: bot.name, agent: bot.agent })
                    }
                  >
                    + 拉入
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  )
}
