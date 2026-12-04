import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Crown, Eye, Lightbulb, Loader2, ShieldCheck, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  COCO_MULTI_MODEL_TEAM_SKILL_ID,
  MULTI_MODEL_AGENT_OPTIONS,
  MULTI_MODEL_TEAM_PRESET_TEMPLATES,
  normalizeMultiModelTeamPreset,
  renderMultiModelTeamSkillMarkdown,
  type MultiModelReviewDepth,
  type MultiModelTeamPreset
} from '../../../../shared/orchestration/multi-model-team-preset'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { TeamRoleCard, type SelectableAgentOption } from './TeamRoleCard'

const REVIEW_DEPTH_OPTIONS: readonly MultiModelReviewDepth[] = ['high', 'xhigh']

export default function MultiModelTeamPage(): React.JSX.Element {
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const closeTeamPage = useAppStore((state) => state.closeTeamPage)
  const { detectedIds } = useDetectedAgents({ kind: 'local' })

  const preset = useMemo(
    () => normalizeMultiModelTeamPreset(settings?.multiModelTeamPreset),
    [settings?.multiModelTeamPreset]
  )
  const [synced, setSynced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  useEffect(() => {
    void window.api.skills
      .marketplaceListInstalled()
      .then((ids) => setSynced(ids.includes(COCO_MULTI_MODEL_TEAM_SKILL_ID)))
      .catch(() => {})
  }, [])

  const agentOptions = useMemo<SelectableAgentOption[]>(() => {
    const installedIds = detectedIds ?? []
    const installedSet = new Set<string>(installedIds)
    const list: SelectableAgentOption[] = MULTI_MODEL_AGENT_OPTIONS.map((item) => ({
      id: item.id,
      label: item.label,
      strength: item.strength,
      installed: installedSet.has(item.id)
    }))
    const knownIds = new Set(list.map((item) => item.id))
    for (const agentId of installedIds) {
      if (!knownIds.has(agentId)) {
        list.push({ id: agentId, label: agentId, installed: true })
        knownIds.add(agentId)
      }
    }
    return list
  }, [detectedIds])

  const generatedMarkdown = useMemo(() => renderMultiModelTeamSkillMarkdown(preset), [preset])

  const patchPreset = (updates: Partial<MultiModelTeamPreset>): void => {
    const next = normalizeMultiModelTeamPreset({
      ...preset,
      ...updates,
      templateId: updates.templateId ?? 'custom'
    })
    void updateSettings({ multiModelTeamPreset: next })
  }

  const handleApplyAndSync = async (): Promise<void> => {
    setBusy(true)
    try {
      await updateSettings({ multiModelTeamPreset: preset })
      const targetAgentIds = Array.from(
        new Set([preset.commanderAgent, preset.advisorAgent, preset.executorAgent])
      )
      const result = await window.api.skills.marketplaceWriteLocal({
        skillId: COCO_MULTI_MODEL_TEAM_SKILL_ID,
        content: generatedMarkdown,
        targetAgentIds
      })
      if (result.ok) {
        setSynced(true)
        const syncedCount = result.installedPaths?.length ?? 1
        toast.success(`已同步协同技能至 ${syncedCount} 个代理技能目录（含 ~/.agents/skills）`)
      } else {
        toast.error(result.error)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleUninstallSkill = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.skills.marketplaceUninstall(COCO_MULTI_MODEL_TEAM_SKILL_ID)
      if (result.ok) {
        setSynced(false)
        toast.success('已移除本机多模型协同技能文件')
      } else {
        toast.error(result.error)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleCopyMarkdown = async (): Promise<void> => {
    await navigator.clipboard.writeText(generatedMarkdown)
    toast.success('已复制完整调度规范 Markdown')
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/60 px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <h1 className="text-sm font-semibold text-foreground">多模型协同</h1>
          <span className="rounded bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            {synced ? '已同步生效' : '未同步'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="xs" onClick={() => setPreviewOpen(true)}>
            <Eye className="size-3" />
            预览规范
          </Button>
          {synced ? (
            <Button
              type="button"
              variant="ghost-muted-destructive"
              size="xs"
              disabled={busy}
              onClick={() => void handleUninstallSkill()}
            >
              <Trash2 className="size-3" />
              移除技能
            </Button>
          ) : null}
          <Button
            type="button"
            variant="default"
            size="xs"
            disabled={busy}
            onClick={() => void handleApplyAndSync()}
          >
            {busy ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
            应用并同步技能
          </Button>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label="关闭多模型协同"
            onClick={closeTeamPage}
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek px-6 py-5">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground">快捷团队预设</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {MULTI_MODEL_TEAM_PRESET_TEMPLATES.map((tpl) => {
                const selected = preset.templateId === tpl.id
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void updateSettings({ multiModelTeamPreset: tpl.preset })}
                    className={cn(
                      'rounded-lg border p-3.5 text-left transition-colors',
                      selected
                        ? 'border-foreground/30 bg-accent/25'
                        : 'border-border/60 bg-card/60 hover:border-border hover:bg-accent/15'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">{tpl.name}</span>
                      {selected ? (
                        <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                          当前预设
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{tpl.tagline}</p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-muted-foreground">自定义三岗位角色</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <TeamRoleCard
                icon={Crown}
                roleTitle="总指挥"
                roleSubtitle="需求理解 · 拆解 · 前端与汇总"
                duties="直接与你对话，拆解任务、做前端视觉与交互验收，把独立硬活派给执行代理，复核后再用简洁中文汇报。"
                selectedAgentId={preset.commanderAgent}
                options={agentOptions}
                onSelectAgent={(commanderAgent) => patchPreset({ commanderAgent })}
              />
              <TeamRoleCard
                icon={Lightbulb}
                roleTitle="军师顾问"
                roleSubtitle="大方案双路出稿 · 文案与交互"
                duties="只读不改文件，基于你的原话独立输出方案视角，帮总指挥润色界面文案与交互引导，避免思维盲区。"
                selectedAgentId={preset.advisorAgent}
                options={agentOptions}
                onSelectAgent={(advisorAgent) => patchPreset({ advisorAgent })}
              />
              <TeamRoleCard
                icon={ShieldCheck}
                roleTitle="执行与审查"
                roleSubtitle="后端硬活 · 浏览器操控 · 两级审查"
                duties="承接接口定死的独立后端/算法/性能模块，并在合并上线前做严格的两级代码审查，守住最后一道防线。"
                selectedAgentId={preset.executorAgent}
                options={agentOptions}
                onSelectAgent={(executorAgent) => patchPreset({ executorAgent })}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-border/60 bg-card/60 p-4">
            <h2 className="text-xs font-semibold text-muted-foreground">协同调度规则</h2>
            <div className="divide-y divide-border/50">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <div>
                  <p className="text-xs font-medium text-foreground">大方案双路独立出稿</p>
                  <p className="text-[11px] text-muted-foreground">
                    架构级大任务由总指挥与军师各自独立出稿（互不剧透），再由总指挥核实合并并标出分歧。
                  </p>
                </div>
                <Switch
                  checked={preset.dualDraftPlans}
                  onCheckedChange={(dualDraftPlans) => patchPreset({ dualDraftPlans })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div>
                  <p className="text-xs font-medium text-foreground">界面文案与交互请军师润色</p>
                  <p className="text-[11px] text-muted-foreground">
                    前端页面由总指挥先做一版，再请军师优化人话文案与交互流程。
                  </p>
                </div>
                <Switch
                  checked={preset.advisorCopyReview}
                  onCheckedChange={(advisorCopyReview) => patchPreset({ advisorCopyReview })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-foreground">
                    合并前两级代码审查（阻断级 vs 建议级）
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    仅算错钱、丢数据、越权、发布事故类问题阻断上线；达到最大轮数后交由你拍板。
                  </p>
                </div>
                <Switch
                  checked={preset.twoTierCodeReview}
                  onCheckedChange={(twoTierCodeReview) => patchPreset({ twoTierCodeReview })}
                />
              </div>

              {preset.twoTierCodeReview ? (
                <div className="flex flex-wrap items-center justify-between gap-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">最大审查轮数</span>
                    {[1, 2, 3].map((rounds) => (
                      <Button
                        key={rounds}
                        type="button"
                        variant={preset.maxReviewRounds === rounds ? 'secondary' : 'outline'}
                        size="xs"
                        onClick={() => patchPreset({ maxReviewRounds: rounds })}
                      >
                        {rounds} 轮
                      </Button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">默认审查深度</span>
                    {REVIEW_DEPTH_OPTIONS.map((depth) => (
                      <Button
                        key={depth}
                        type="button"
                        variant={preset.defaultReviewDepth === depth ? 'secondary' : 'outline'}
                        size="xs"
                        onClick={() => patchPreset({ defaultReviewDepth: depth })}
                      >
                        {depth === 'high' ? 'high（敏感文件升 xhigh）' : '全量 xhigh'}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div>
                  <p className="text-xs font-medium text-foreground">错误沉淀为硬性检查</p>
                  <p className="text-[11px] text-muted-foreground">
                    被纠正或审查退回一次，在同一改动里写成类型约束或守卫单测，杜绝同类问题复发。
                  </p>
                </div>
                <Switch
                  checked={preset.hardenMistakesIntoChecks}
                  onCheckedChange={(hardenMistakesIntoChecks) =>
                    patchPreset({ hardenMistakesIntoChecks })
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              协同技能规范预览（~/.agents/skills/{COCO_MULTI_MODEL_TEAM_SKILL_ID}/SKILL.md）
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="max-h-[55vh] overflow-y-auto scrollbar-sleek rounded-md border border-border/60 bg-muted/20 p-3">
              <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground/90">
                {generatedMarkdown}
              </pre>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void handleCopyMarkdown()}
              >
                <Copy className="size-3" />
                复制全文
              </Button>
              <Button
                type="button"
                variant="default"
                size="xs"
                onClick={() => setPreviewOpen(false)}
              >
                关闭
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
