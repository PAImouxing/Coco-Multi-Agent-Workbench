import { useState } from 'react'
import { FolderOpen, Plus } from 'lucide-react'
import {
  MULTI_MODEL_TEAM_PRESET_TEMPLATES,
  type MultiModelTeamTemplateId
} from '../../../../shared/orchestration/multi-model-team-preset'
import type { CreateTeamGroupInput } from '../../../../shared/orchestration/multi-model-team-groups'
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
import { cn } from '@/lib/class-names'
import type { SelectableAgentOption } from './TeamRoleCard'

type TeamGroupCreateDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentOptions: readonly SelectableAgentOption[]
  onCreate: (input: CreateTeamGroupInput) => Promise<void>
}

function resolveRecommendedDefaults(agentOptions: readonly SelectableAgentOption[]): {
  templateId: MultiModelTeamTemplateId
  commanderAgent: string
  advisorAgent: string
  executorAgent: string
} {
  const installed = new Set(agentOptions.filter((opt) => opt.installed).map((opt) => opt.id))
  if (!installed.has('claude') && (installed.has('antigravity') || installed.has('codex'))) {
    return {
      templateId: 'dual-model-practical',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex'
    }
  }
  return {
    templateId: 'tri-model-gold',
    commanderAgent: 'claude',
    advisorAgent: 'antigravity',
    executorAgent: 'codex'
  }
}

export function TeamGroupCreateDialog({
  open,
  onOpenChange,
  agentOptions,
  onCreate
}: TeamGroupCreateDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>新建多模型协同群组</DialogTitle>
        </DialogHeader>
        {open ? (
          <TeamGroupCreateForm
            key="create-group-form"
            agentOptions={agentOptions}
            onClose={() => onOpenChange(false)}
            onCreate={onCreate}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function TeamGroupCreateForm({
  agentOptions,
  onClose,
  onCreate
}: {
  agentOptions: readonly SelectableAgentOption[]
  onClose: () => void
  onCreate: (input: CreateTeamGroupInput) => Promise<void>
}): React.JSX.Element {
  const defaults = resolveRecommendedDefaults(agentOptions)
  const [name, setName] = useState('')
  const [templateId, setTemplateId] = useState<MultiModelTeamTemplateId>(defaults.templateId)
  const [commanderAgent, setCommanderAgent] = useState(defaults.commanderAgent)
  const [advisorAgent, setAdvisorAgent] = useState(defaults.advisorAgent)
  const [executorAgent, setExecutorAgent] = useState(defaults.executorAgent)
  const [projectDir, setProjectDir] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const installedSet = new Set(agentOptions.filter((opt) => opt.installed).map((opt) => opt.id))
  const missingAgents = Array.from(new Set([commanderAgent, advisorAgent, executorAgent])).filter(
    (id) => !installedSet.has(id)
  )

  const applyTemplate = (tplId: MultiModelTeamTemplateId): void => {
    setTemplateId(tplId)
    const tpl = MULTI_MODEL_TEAM_PRESET_TEMPLATES.find((item) => item.id === tplId)
    if (tpl) {
      setCommanderAgent(tpl.preset.commanderAgent)
      setAdvisorAgent(tpl.preset.advisorAgent)
      setExecutorAgent(tpl.preset.executorAgent)
    }
  }

  const handlePickDir = async (): Promise<void> => {
    const picked = await window.api.skills.teamGroupPickProjectDir()
    if (picked) {
      setProjectDir(picked)
    }
  }

  const handleSubmit = async (): Promise<void> => {
    setSubmitting(true)
    try {
      await onCreate({
        name: name.trim() || '新建多模型协同群',
        templateId,
        commanderAgent,
        advisorAgent,
        executorAgent,
        projectDir
      })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-foreground">群组名称</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如：跨境主力群、财务对账群、Coco 研发群"
          className="h-8"
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-foreground">快捷角色模板</label>
        <div className="grid grid-cols-2 gap-2">
          {MULTI_MODEL_TEAM_PRESET_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl.id)}
              className={cn(
                'rounded-md border p-2.5 text-left transition-colors',
                templateId === tpl.id
                  ? 'border-foreground/30 bg-accent/25'
                  : 'border-border/60 bg-card/50 hover:bg-accent/10'
              )}
            >
              <div className="text-xs font-medium text-foreground">{tpl.name}</div>
              <div className="mt-0.5 line-clamp-2 text-[10.5px] text-muted-foreground">
                {tpl.tagline}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ['总指挥', commanderAgent, setCommanderAgent],
            ['军师顾问', advisorAgent, setAdvisorAgent],
            ['执行与审查', executorAgent, setExecutorAgent]
          ] as const
        ).map(([label, val, setter]) => (
          <div key={label} className="space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
            <Select
              value={val}
              onValueChange={(next) => {
                setTemplateId('custom')
                setter(next)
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
        ))}
      </div>

      {missingAgents.length > 0 ? (
        <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
          提示：当前所选代理（{missingAgents.join('、')}）尚未在本机检测到，建议改选带 ✓
          的已安装代理或先前往设置安装。
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-foreground">
          绑定项目目录（可选，用于独立记忆库落盘）
        </label>
        <div className="flex items-center gap-2">
          <Input
            readOnly
            variant="code"
            value={projectDir ?? ''}
            placeholder="未绑定时自动隔离在 ~/.coco/team-groups/<群ID>/memory"
            className="h-8 flex-1"
          />
          <Button type="button" variant="outline" size="xs" onClick={() => void handlePickDir()}>
            <FolderOpen className="size-3" />
            选择
          </Button>
        </div>
      </div>

      <p className="rounded-md bg-muted/30 px-2.5 py-2 text-[11px] text-muted-foreground">
        创建后将自动建立该群组、自动生成 3 位初始 Bot 员工并拉入群，同时初始化独立记忆库（
        <code>BASELINE.md</code> / <code>STATE_LOG.md</code>），支持随时自定义修改。
      </p>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="xs" onClick={onClose}>
          取消
        </Button>
        <Button
          type="button"
          variant="default"
          size="xs"
          disabled={submitting}
          onClick={() => void handleSubmit()}
        >
          <Plus className="size-3" />
          创建群组与初始员工
        </Button>
      </div>
    </div>
  )
}
