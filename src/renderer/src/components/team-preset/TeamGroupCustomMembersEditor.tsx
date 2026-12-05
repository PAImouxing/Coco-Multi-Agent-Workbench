import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import type { SelectableAgentOption } from './TeamRoleCard'
import { TeamAgentModelEffortSelects } from './TeamAgentModelEffortSelects'
import type { TeamAgentModelCatalogState } from './useTeamAgentModelCatalog'

export type EditableCustomMember = {
  key: string
  name: string
  agentId: string
  modelId?: string
  effort?: string
  readOnly: boolean
}

export function TeamGroupCustomMembersEditor({
  members,
  agentOptions,
  modelCatalog,
  onAdd,
  onUpdate,
  onRemove
}: {
  members: readonly EditableCustomMember[]
  agentOptions: readonly SelectableAgentOption[]
  modelCatalog: TeamAgentModelCatalogState
  onAdd: () => void
  onUpdate: (key: string, patch: Partial<Omit<EditableCustomMember, 'key'>>) => void
  onRemove: (key: string) => void
}): React.JSX.Element {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted-foreground">
          群成员列表（{members.length} 位）
        </span>
        <Button type="button" variant="outline" size="xs" onClick={onAdd}>
          <Plus className="size-3" />
          添加成员
        </Button>
      </div>
      <div className="max-h-56 space-y-2 overflow-y-auto scrollbar-sleek pr-0.5">
        {members.map((member, index) => (
          <div
            key={member.key}
            className="space-y-1.5 rounded-md border border-border/60 bg-card/50 p-2"
          >
            <div className="flex items-center gap-1.5">
              <Input
                value={member.name}
                onChange={(e) => onUpdate(member.key, { name: e.target.value })}
                placeholder={`成员 ${index + 1} 角色名`}
                className="h-7 min-w-0 flex-1"
              />
              <div className="w-36 shrink-0">
                <Select
                  value={member.agentId}
                  onValueChange={(next) =>
                    onUpdate(member.key, { agentId: next, modelId: undefined, effort: undefined })
                  }
                >
                  <SelectTrigger size="sm" className="h-7 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {agentOptions.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        {opt.installed ? `✓ ${opt.label}` : opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant={member.readOnly ? 'secondary' : 'outline'}
                size="xs"
                className="shrink-0"
                title={member.readOnly ? '只读成员（禁改文件）' : '可写成员（可执行改代码）'}
                onClick={() => onUpdate(member.key, { readOnly: !member.readOnly })}
              >
                {member.readOnly ? '只读' : '可写'}
              </Button>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                disabled={members.length <= 1}
                aria-label="移除该成员"
                title="移除该成员"
                onClick={() => onRemove(member.key)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
            <TeamAgentModelEffortSelects
              agentId={member.agentId}
              modelId={member.modelId}
              effort={member.effort}
              discoveredModels={modelCatalog.discoveredByAgent[member.agentId]}
              loading={modelCatalog.loadingAgents.has(member.agentId)}
              layout="row"
              onChangeModel={(modelId) => onUpdate(member.key, { modelId })}
              onChangeEffort={(effort) => onUpdate(member.key, { effort })}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
