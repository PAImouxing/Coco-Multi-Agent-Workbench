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

export function TeamGroupCreateDialog({
  open,
  onOpenChange,
  agentOptions,
  onCreate
}: TeamGroupCreateDialogProps): React.JSX.Element {
  const [name, setName] = useState('')
  const [templateId, setTemplateId] = useState<MultiModelTeamTemplateId>('tri-model-gold')
  const [commanderAgent, setCommanderAgent] = useState('claude')
  const [advisorAgent, setAdvisorAgent] = useState('antigravity')
  const [executorAgent, setExecutorAgent] = useState('codex')
  const [projectDir, setProjectDir] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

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
      setName('')
      setProjectDir(null)
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>新建多模型协同群组</DialogTitle>
        </DialogHeader>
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
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void handlePickDir()}
              >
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
            <Button type="button" variant="outline" size="xs" onClick={() => onOpenChange(false)}>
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
      </DialogContent>
    </Dialog>
  )
}
