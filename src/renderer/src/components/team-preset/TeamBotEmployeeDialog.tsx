import { useState } from 'react'
import type { TeamBotEmployee } from '../../../../shared/orchestration/multi-model-team-groups'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type { SelectableAgentOption } from './TeamRoleCard'
import { TeamAgentModelEffortSelects } from './TeamAgentModelEffortSelects'
import { useTeamAgentModelCatalog } from './useTeamAgentModelCatalog'

type TeamBotEmployeeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialEmployee: TeamBotEmployee | null
  agentOptions: readonly SelectableAgentOption[]
  onSave: (employee: Omit<TeamBotEmployee, 'id'> & { id?: string }) => void
}

function TeamBotEmployeeForm({
  initialEmployee,
  agentOptions,
  onCancel,
  onSave
}: {
  initialEmployee: TeamBotEmployee | null
  agentOptions: readonly SelectableAgentOption[]
  onCancel: () => void
  onSave: (employee: Omit<TeamBotEmployee, 'id'> & { id?: string }) => void
}): React.JSX.Element {
  const [name, setName] = useState(initialEmployee?.name ?? '')
  const [roleTitle, setRoleTitle] = useState(initialEmployee?.roleTitle ?? '专员 Bot')
  const [agentId, setAgentId] = useState(
    initialEmployee?.agentId ?? agentOptions.find((a) => a.installed)?.id ?? 'antigravity'
  )
  const [modelId, setModelId] = useState<string | undefined>(initialEmployee?.modelId)
  const [effort, setEffort] = useState<string | undefined>(initialEmployee?.effort)
  const [readOnly, setReadOnly] = useState(initialEmployee?.readOnly ?? false)
  const [duties, setDuties] = useState(initialEmployee?.duties ?? '')
  const [customRules, setCustomRules] = useState(initialEmployee?.customRules ?? '')
  const modelCatalog = useTeamAgentModelCatalog([agentId], true)

  const handleSave = (): void => {
    onSave({
      ...(initialEmployee ? { id: initialEmployee.id } : {}),
      name: name.trim() || '新建 Bot 员工',
      roleTitle: roleTitle.trim() || '协作成员',
      agentId,
      ...(modelId ? { modelId } : {}),
      ...(effort ? { effort } : {}),
      readOnly,
      duties: duties.trim(),
      customRules: customRules.trim(),
      source: initialEmployee?.source ?? 'custom',
      ...(initialEmployee?.nativeBotId ? { nativeBotId: initialEmployee.nativeBotId } : {})
    })
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">员工名称</label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：质检验收 Bot"
            className="h-8"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">岗位头衔</label>
          <Input
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            placeholder="例如：代码审查 / 选品分析"
            className="h-8"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 items-end gap-2.5">
        <div className="space-y-1">
          <label className="text-xs font-medium text-foreground">底层执行代理</label>
          <Select
            value={agentId}
            onValueChange={(next) => {
              setAgentId(next)
              setModelId(undefined)
              setEffort(undefined)
            }}
          >
            <SelectTrigger size="sm" className="w-full">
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
        <div className="flex h-8 items-center justify-between rounded-md border border-border/60 px-2.5">
          <span className="text-xs text-foreground">只读分析（禁止改文件）</span>
          <Switch checked={readOnly} onCheckedChange={setReadOnly} />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-foreground">具体模型与思考深度（可选）</label>
        <TeamAgentModelEffortSelects
          agentId={agentId}
          modelId={modelId}
          effort={effort}
          discoveredModels={modelCatalog.discoveredByAgent[agentId]}
          loading={modelCatalog.loadingAgents.has(agentId)}
          layout="row"
          onChangeModel={setModelId}
          onChangeEffort={setEffort}
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-foreground">核心职责</label>
        <textarea
          value={duties}
          onChange={(e) => setDuties(e.target.value)}
          rows={2}
          placeholder="描述这位 Bot 员工在群组里负责什么工作…"
          className="w-full rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-foreground/40"
        />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium text-foreground">专属行为规则（可选）</label>
        <textarea
          value={customRules}
          onChange={(e) => setCustomRules(e.target.value)}
          rows={3}
          placeholder="例如：输出必须带代码行号与测试数据；发现阻断级问题直接退回…"
          className="w-full rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-foreground/40"
        />
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" size="xs" onClick={onCancel}>
          取消
        </Button>
        <Button type="button" variant="default" size="xs" onClick={handleSave}>
          保存员工
        </Button>
      </div>
    </div>
  )
}

export function TeamBotEmployeeDialog({
  open,
  onOpenChange,
  initialEmployee,
  agentOptions,
  onSave
}: TeamBotEmployeeDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{initialEmployee ? '编辑 Bot 员工' : '新建独立 Bot 员工'}</DialogTitle>
        </DialogHeader>
        {open ? (
          <TeamBotEmployeeForm
            key={initialEmployee?.id ?? 'new-employee'}
            initialEmployee={initialEmployee}
            agentOptions={agentOptions}
            onCancel={() => onOpenChange(false)}
            onSave={(payload) => {
              onSave(payload)
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
