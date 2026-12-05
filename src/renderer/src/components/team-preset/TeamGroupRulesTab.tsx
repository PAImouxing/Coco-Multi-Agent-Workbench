import { Crown, Lightbulb, Pencil, ShieldCheck, UserMinus } from 'lucide-react'
import type { MultiModelReviewDepth } from '../../../../shared/orchestration/multi-model-team-preset'
import type {
  MultiModelTeamGroup,
  TeamBotEmployee,
  TeamCoreRole,
  TeamGroupChatReplyMode,
  TeamGroupRules
} from '../../../../shared/orchestration/multi-model-team-groups'
import { formatTeamAgentModelSummary } from '../../../../shared/orchestration/team-group-model-options'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { TeamRoleCard, type SelectableAgentOption } from './TeamRoleCard'
import { useTeamAgentModelCatalog } from './useTeamAgentModelCatalog'

const REVIEW_DEPTH_OPTIONS: readonly MultiModelReviewDepth[] = ['high', 'xhigh']

type RuleSwitchItem = {
  key: keyof Pick<
    TeamGroupRules,
    | 'oneTurnAlignmentAndThreeQuestions'
    | 'githubFirstReuse'
    | 'aiComplianceAndSafety'
    | 'projectMemoryLoop'
    | 'dualDraftPlans'
    | 'advisorCopyReview'
    | 'twoTierCodeReview'
    | 'hardenMistakesIntoChecks'
  >
  title: string
  description: string
}

const RULE_SWITCH_ITEMS: readonly RuleSwitchItem[] = [
  {
    key: 'oneTurnAlignmentAndThreeQuestions',
    title: '一轮合一对齐 + 三问法则前置',
    description:
      '第一轮直接给齐简明复述、查原始代码/运行时隐患、顶尖边界拓展、真实测试自证与选择题拍板，彻底防返工。'
  },
  {
    key: 'githubFirstReuse',
    title: 'GitHub 优先复用适配',
    description:
      '新增或改造功能前优先检索 GitHub 高星、高收藏、近期维护的开源方案，核验协议与合规后改造适配。'
  },
  {
    key: 'aiComplianceAndSafety',
    title: 'AI 合规与工程防爆红线',
    description:
      '严守厂商 ToS 禁逆向抓私有接口；禁并发叠加重型构建/typecheck 爆内存；交付严格区分已实测与未验证。'
  },
  {
    key: 'projectMemoryLoop',
    title: '群独立记忆防遗忘闭环',
    description:
      '改前必读本群 BASELINE.md 与 STATE_LOG.md 报锚点，改后倒序追加，保留最近 10 条超量自动归档。'
  },
  {
    key: 'dualDraftPlans',
    title: '大方案双路独立出稿',
    description:
      '架构级大任务由总指挥与军师各自独立出稿（互不剧透、军师禁改文件），核实代码后合并并标出分歧。'
  },
  {
    key: 'advisorCopyReview',
    title: '界面文案与交互请军师润色',
    description: '前端页面由总指挥先做初版，再请军师优化人话文案与交互引导。'
  },
  {
    key: 'twoTierCodeReview',
    title: '合并前两级代码审查（阻断级 vs 建议级）',
    description: '仅算错钱、丢数据、越权、发布事故类问题阻断上线；达到最大轮数后交由负责人拍板。'
  },
  {
    key: 'hardenMistakesIntoChecks',
    title: '错误沉淀为硬性检查',
    description: '被纠正或审查退回一次，在同一改动里写成类型约束或守卫单测，杜绝同类问题复发。'
  }
]

type TeamGroupRulesTabProps = {
  group: MultiModelTeamGroup
  inGroupEmployees: readonly TeamBotEmployee[]
  agentOptions: readonly SelectableAgentOption[]
  onSelectCoreRoleAgent: (role: TeamCoreRole, agentId: string) => void
  onSelectCoreRoleModelEffort: (
    role: TeamCoreRole,
    patch: { modelId?: string | null; effort?: string | null }
  ) => void
  onChangeReplyMode: (mode: TeamGroupChatReplyMode) => void
  onPatchRules: (updates: Partial<TeamGroupRules>) => void
  onEditEmployee: (employee: TeamBotEmployee) => void
  onRemoveEmployee: (employeeId: string) => void
}

export function TeamGroupRulesTab({
  group,
  inGroupEmployees,
  agentOptions,
  onSelectCoreRoleAgent,
  onSelectCoreRoleModelEffort,
  onChangeReplyMode,
  onPatchRules,
  onEditEmployee,
  onRemoveEmployee
}: TeamGroupRulesTabProps): React.JSX.Element {
  const modelCatalog = useTeamAgentModelCatalog(
    [group.commanderAgent, group.advisorAgent, group.executorAgent],
    true
  )

  return (
    <div className="space-y-5 pb-10">
      <div className="space-y-2">
        <h2 className="text-xs font-semibold text-muted-foreground">
          本群核心三岗位模型（修改时自动联动更新本群对应员工，防规范冲突）
        </h2>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <TeamRoleCard
            icon={Crown}
            roleTitle="总指挥"
            roleSubtitle="需求理解 · 拆解 · 前端与汇总"
            duties="直接与你对话，拆解任务、做前端视觉验收、调度在群员工并汇总汇报。"
            selectedAgentId={group.commanderAgent}
            selectedModelId={group.commanderModelId}
            selectedEffort={group.commanderEffort}
            discoveredModels={modelCatalog.discoveredByAgent[group.commanderAgent]}
            loadingModels={modelCatalog.loadingAgents.has(group.commanderAgent)}
            options={agentOptions}
            onSelectAgent={(agentId) => onSelectCoreRoleAgent('commander', agentId)}
            onSelectModel={(modelId) =>
              onSelectCoreRoleModelEffort('commander', { modelId: modelId ?? null })
            }
            onSelectEffort={(effort) =>
              onSelectCoreRoleModelEffort('commander', { effort: effort ?? null })
            }
          />
          <TeamRoleCard
            icon={Lightbulb}
            roleTitle="军师顾问"
            roleSubtitle="大方案双路出稿 · 文案与交互"
            duties="只读不改文件，基于原话独立输出方案视角，润色界面文案与交互流程。"
            selectedAgentId={group.advisorAgent}
            selectedModelId={group.advisorModelId}
            selectedEffort={group.advisorEffort}
            discoveredModels={modelCatalog.discoveredByAgent[group.advisorAgent]}
            loadingModels={modelCatalog.loadingAgents.has(group.advisorAgent)}
            options={agentOptions}
            onSelectAgent={(agentId) => onSelectCoreRoleAgent('advisor', agentId)}
            onSelectModel={(modelId) =>
              onSelectCoreRoleModelEffort('advisor', { modelId: modelId ?? null })
            }
            onSelectEffort={(effort) =>
              onSelectCoreRoleModelEffort('advisor', { effort: effort ?? null })
            }
          />
          <TeamRoleCard
            icon={ShieldCheck}
            roleTitle="执行与审查"
            roleSubtitle="后端硬活 · 浏览器操控 · 两级审查"
            duties="承接接口定死的独立后端/算法/性能模块，并在合并前做严格两级审查。"
            selectedAgentId={group.executorAgent}
            selectedModelId={group.executorModelId}
            selectedEffort={group.executorEffort}
            discoveredModels={modelCatalog.discoveredByAgent[group.executorAgent]}
            loadingModels={modelCatalog.loadingAgents.has(group.executorAgent)}
            options={agentOptions}
            onSelectAgent={(agentId) => onSelectCoreRoleAgent('executor', agentId)}
            onSelectModel={(modelId) =>
              onSelectCoreRoleModelEffort('executor', { modelId: modelId ?? null })
            }
            onSelectEffort={(effort) =>
              onSelectCoreRoleModelEffort('executor', { effort: effort ?? null })
            }
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/60 px-4 py-3">
        <div>
          <h2 className="text-xs font-semibold text-foreground">真实多 Bot 群聊默认回复模式</h2>
          <p className="text-[11px] text-muted-foreground">
            进入原生多 Bot 群聊后，控制成员如何响应你的消息（群聊内也可随时切换）
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {(
            [
              ['commander', '总指挥主导（推荐）'],
              ['mentions', '仅 @ 点名'],
              ['all', '全员并发']
            ] as const
          ).map(([mode, label]) => {
            const active = (group.chatReplyMode ?? 'commander') === mode
            return (
              <Button
                key={mode}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="xs"
                onClick={() => onChangeReplyMode(mode)}
              >
                {label}
              </Button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border/60 bg-card/60 p-4">
        <h2 className="text-xs font-semibold text-muted-foreground">
          在群 Bot 员工与权限（{inGroupEmployees.length} 位）
        </h2>
        {inGroupEmployees.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            当前群暂无 Bot 员工，可在左侧「独立 Bot 员工」列表中点「+ 拉入」或新建专属员工。
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {inGroupEmployees.map((emp) => (
              <div
                key={emp.id}
                className="flex flex-col justify-between gap-2 rounded-md border border-border/60 bg-background/70 p-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-foreground">{emp.name}</span>
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {formatTeamAgentModelSummary(emp.agentId, emp.modelId, emp.effort)} ·{' '}
                      {emp.readOnly ? '只读' : '可写'}
                    </span>
                  </div>
                  {emp.duties ? (
                    <p className="line-clamp-2 text-[11px] text-muted-foreground">{emp.duties}</p>
                  ) : null}
                  {emp.customRules ? (
                    <p className="line-clamp-2 text-[10.5px] text-foreground/80">
                      规则：{emp.customRules}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs-compact"
                    onClick={() => onEditEmployee(emp)}
                  >
                    <Pencil className="size-2.5" />
                    改角色/规则
                  </Button>
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs-compact"
                    onClick={() => onRemoveEmployee(emp.id)}
                  >
                    <UserMinus className="size-2.5" />
                    移出本群
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border border-border/60 bg-card/60 p-4">
        <h2 className="text-xs font-semibold text-muted-foreground">本群独立行为与调度规则</h2>
        <div className="divide-y divide-border/50">
          {RULE_SWITCH_ITEMS.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 py-2.5">
              <div>
                <p className="text-xs font-medium text-foreground">{item.title}</p>
                <p className="text-[11px] text-muted-foreground">{item.description}</p>
              </div>
              <Switch
                checked={group.rules[item.key]}
                onCheckedChange={(checked) => onPatchRules({ [item.key]: checked })}
              />
            </div>
          ))}

          {group.rules.twoTierCodeReview ? (
            <div className="flex flex-wrap items-center justify-between gap-4 py-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">最大审查轮数</span>
                {[1, 2, 3].map((rounds) => (
                  <Button
                    key={rounds}
                    type="button"
                    variant={group.rules.maxReviewRounds === rounds ? 'secondary' : 'outline'}
                    size="xs"
                    onClick={() => onPatchRules({ maxReviewRounds: rounds })}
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
                    variant={group.rules.defaultReviewDepth === depth ? 'secondary' : 'outline'}
                    size="xs"
                    onClick={() => onPatchRules({ defaultReviewDepth: depth })}
                  >
                    {depth === 'high' ? 'high（敏感文件升 xhigh）' : '全量 xhigh'}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-1.5 pt-2">
          <label className="text-xs font-medium text-foreground">
            本群自定义补充行为规则（仅作用于本群，不污染其他群）
          </label>
          <textarea
            value={group.rules.customBehaviorRules}
            onChange={(e) => onPatchRules({ customBehaviorRules: e.target.value })}
            rows={3}
            placeholder="例如：所有选品输出必须附带竞品价格区间与利润率估算；财务对账保留两位小数…"
            className="w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-foreground/40"
          />
        </div>
      </div>
    </div>
  )
}
