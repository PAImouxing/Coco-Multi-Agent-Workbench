import { useState } from 'react'
import { FolderOpen, Plus, Sparkles, Users } from 'lucide-react'
import {
  MULTI_MODEL_TEAM_PRESET_TEMPLATES,
  type MultiModelTeamTemplateId
} from '../../../../shared/orchestration/multi-model-team-preset'
import type {
  CreateTeamGroupInput,
  CustomGroupMemberDraft
} from '../../../../shared/orchestration/multi-model-team-groups'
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
import {
  TeamGroupCustomMembersEditor,
  type EditableCustomMember
} from './TeamGroupCustomMembersEditor'
import { TeamAgentModelEffortSelects } from './TeamAgentModelEffortSelects'
import { useTeamAgentModelCatalog } from './useTeamAgentModelCatalog'

type TeamGroupCreateDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentOptions: readonly SelectableAgentOption[]
  onCreate: (input: CreateTeamGroupInput) => Promise<void>
}

type CreateMode = 'custom' | 'preset'

function resolveRecommendedDefaults(agentOptions: readonly SelectableAgentOption[]): {
  templateId: MultiModelTeamTemplateId
  commanderAgent: string
  advisorAgent: string
  executorAgent: string
  primaryInstalledAgent: string
  secondaryInstalledAgent: string
} {
  const installedList = agentOptions.filter((opt) => opt.installed).map((opt) => opt.id)
  const installed = new Set(installedList)
  const primary =
    (installed.has('antigravity') && 'antigravity') ||
    (installed.has('claude') && 'claude') ||
    installedList[0] ||
    'antigravity'
  const secondary =
    (installed.has('codex') && 'codex') || installedList.find((id) => id !== primary) || primary

  if (!installed.has('claude') && (installed.has('antigravity') || installed.has('codex'))) {
    return {
      templateId: 'dual-model-practical',
      commanderAgent: 'antigravity',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      primaryInstalledAgent: primary,
      secondaryInstalledAgent: secondary
    }
  }
  return {
    templateId: 'tri-model-gold',
    commanderAgent: 'claude',
    advisorAgent: 'antigravity',
    executorAgent: 'codex',
    primaryInstalledAgent: primary,
    secondaryInstalledAgent: secondary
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
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>新建群组</DialogTitle>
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
  const [mode, setMode] = useState<CreateMode>('custom')
  const [name, setName] = useState('')
  const [templateId, setTemplateId] = useState<MultiModelTeamTemplateId>(defaults.templateId)
  const [presetRoles, setPresetRoles] = useState<
    Record<
      'commander' | 'advisor' | 'executor',
      { agentId: string; modelId?: string; effort?: string }
    >
  >(() => ({
    commander: { agentId: defaults.commanderAgent },
    advisor: { agentId: defaults.advisorAgent },
    executor: { agentId: defaults.executorAgent }
  }))
  const [customMembers, setCustomMembers] = useState<EditableCustomMember[]>(() => [
    { key: 'm-1', name: '群主 / 协调者', agentId: defaults.primaryInstalledAgent, readOnly: false },
    { key: 'm-2', name: '执行成员', agentId: defaults.secondaryInstalledAgent, readOnly: false }
  ])
  const [projectDir, setProjectDir] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const installedSet = new Set(agentOptions.filter((opt) => opt.installed).map((opt) => opt.id))
  const activeAgentIds =
    mode === 'custom'
      ? customMembers.map((m) => m.agentId)
      : [presetRoles.commander.agentId, presetRoles.advisor.agentId, presetRoles.executor.agentId]
  const modelCatalog = useTeamAgentModelCatalog(activeAgentIds, true)
  const missingAgents = Array.from(new Set(activeAgentIds)).filter(
    (id) => id && !installedSet.has(id)
  )

  const applyTemplate = (tplId: MultiModelTeamTemplateId): void => {
    setTemplateId(tplId)
    const tpl = MULTI_MODEL_TEAM_PRESET_TEMPLATES.find((item) => item.id === tplId)
    if (tpl) {
      setPresetRoles({
        commander: { agentId: tpl.preset.commanderAgent },
        advisor: { agentId: tpl.preset.advisorAgent },
        executor: { agentId: tpl.preset.executorAgent }
      })
    }
  }

  const handleAddCustomMember = (): void => {
    const nextIndex = customMembers.length + 1
    setCustomMembers((prev) => [
      ...prev,
      {
        key: `m-${Date.now().toString(36)}-${nextIndex}`,
        name: `成员 ${nextIndex}`,
        agentId: defaults.primaryInstalledAgent,
        readOnly: false
      }
    ])
  }

  const handleUpdateCustomMember = (
    key: string,
    patch: Partial<Omit<EditableCustomMember, 'key'>>
  ): void => {
    setCustomMembers((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)))
  }

  const handleRemoveCustomMember = (key: string): void => {
    setCustomMembers((prev) => (prev.length <= 1 ? prev : prev.filter((m) => m.key !== key)))
  }

  const handlePickDir = async (): Promise<void> => {
    const picked = await window.api.skills.teamGroupPickProjectDir()
    if (picked) {
      setProjectDir(picked)
    }
  }

  const canSubmit =
    !submitting &&
    (mode === 'preset' || customMembers.some((member) => member.agentId.trim().length > 0))

  const handleSubmit = async (): Promise<void> => {
    if (!canSubmit) {
      return
    }
    setSubmitting(true)
    try {
      if (mode === 'custom') {
        const drafts: CustomGroupMemberDraft[] = customMembers.map((m) => ({
          name: m.name.trim(),
          roleTitle: m.name.trim(),
          agentId: m.agentId,
          ...(m.modelId ? { modelId: m.modelId } : {}),
          ...(m.effort ? { effort: m.effort } : {}),
          readOnly: m.readOnly
        }))
        await onCreate({
          name: name.trim() || '新建群组',
          templateId: 'custom',
          commanderAgent: customMembers[0]?.agentId ?? defaults.primaryInstalledAgent,
          advisorAgent: customMembers[0]?.agentId ?? defaults.primaryInstalledAgent,
          executorAgent:
            customMembers[1]?.agentId ??
            customMembers[0]?.agentId ??
            defaults.primaryInstalledAgent,
          projectDir,
          customMembers: drafts
        })
      } else {
        await onCreate({
          name: name.trim() || '新建群组',
          templateId,
          commanderAgent: presetRoles.commander.agentId,
          commanderModelId: presetRoles.commander.modelId,
          commanderEffort: presetRoles.commander.effort,
          advisorAgent: presetRoles.advisor.agentId,
          advisorModelId: presetRoles.advisor.modelId,
          advisorEffort: presetRoles.advisor.effort,
          executorAgent: presetRoles.executor.agentId,
          executorModelId: presetRoles.executor.modelId,
          executorEffort: presetRoles.executor.effort,
          projectDir
        })
      }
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
          placeholder="例如：日常研发群、文案策划群、跨境主力群"
          className="h-8"
        />
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted/50 p-1">
          <button
            type="button"
            onClick={() => setMode('custom')}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              mode === 'custom'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Users className="size-3.5" />
            自定义成员
          </button>
          <button
            type="button"
            onClick={() => setMode('preset')}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              mode === 'preset'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Sparkles className="size-3.5" />
            从预设模板选
          </button>
        </div>

        {mode === 'custom' ? (
          <TeamGroupCustomMembersEditor
            members={customMembers}
            agentOptions={agentOptions}
            modelCatalog={modelCatalog}
            onAdd={handleAddCustomMember}
            onUpdate={handleUpdateCustomMember}
            onRemove={handleRemoveCustomMember}
          />
        ) : (
          <div className="space-y-3">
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

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['commander', '总指挥'],
                  ['advisor', '军师顾问'],
                  ['executor', '执行与审查']
                ] as const
              ).map(([roleKey, label]) => {
                const role = presetRoles[roleKey]
                return (
                  <div key={roleKey} className="space-y-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
                    <Select
                      value={role.agentId}
                      onValueChange={(next) => {
                        setTemplateId('custom')
                        setPresetRoles((prev) => ({
                          ...prev,
                          [roleKey]: { agentId: next }
                        }))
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
                    <TeamAgentModelEffortSelects
                      agentId={role.agentId}
                      modelId={role.modelId}
                      effort={role.effort}
                      discoveredModels={modelCatalog.discoveredByAgent[role.agentId]}
                      loading={modelCatalog.loadingAgents.has(role.agentId)}
                      layout="stack"
                      onChangeModel={(modelId) =>
                        setPresetRoles((prev) => ({
                          ...prev,
                          [roleKey]: { ...prev[roleKey], modelId }
                        }))
                      }
                      onChangeEffort={(effort) =>
                        setPresetRoles((prev) => ({
                          ...prev,
                          [roleKey]: { ...prev[roleKey], effort }
                        }))
                      }
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {missingAgents.length > 0 ? (
        <div className="rounded-md border border-annotation-highlight/35 bg-annotation-highlight/10 px-2.5 py-2 text-[11px] leading-relaxed text-foreground">
          提示：当前选中的 <span className="font-mono">{missingAgents.join('、')}</span>{' '}
          尚未在本机检测到安装。仍可创建群组，建议优先选择带「✓」的已安装代理。
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-foreground">
          绑定项目目录（可选，用于独立记忆库落盘）
        </label>
        <div className="flex items-center gap-2">
          <Input
            variant="code"
            value={projectDir ?? ''}
            onChange={(e) => setProjectDir(e.target.value.trim() || null)}
            placeholder="不绑定时自动落盘在 ~/.coco/team-groups/<群ID>/memory"
            className="h-8"
          />
          <Button type="button" variant="outline" size="sm" onClick={() => void handlePickDir()}>
            <FolderOpen className="size-3.5" />
            选择
          </Button>
        </div>
      </div>

      <div className="rounded-md bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        {mode === 'custom'
          ? `创建后将自动建立该群组与 ${customMembers.length} 位自定义成员，并初始化独立记忆库（BASELINE.md / STATE_LOG.md）；后续可随时右键群组修改详细设置。`
          : '创建后将自动建立该群组与预设的 3 位初始成员，并初始化独立记忆库（BASELINE.md / STATE_LOG.md），支持随时自定义修改。'}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          取消
        </Button>
        <Button type="button" size="sm" disabled={!canSubmit} onClick={() => void handleSubmit()}>
          <Plus className="size-3.5" />
          {mode === 'custom' ? `创建群组（${customMembers.length} 人）` : '按预设创建群组'}
        </Button>
      </div>
    </div>
  )
}
