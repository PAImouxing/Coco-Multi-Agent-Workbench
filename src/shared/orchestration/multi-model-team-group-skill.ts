import { MULTI_MODEL_AGENT_OPTIONS } from './multi-model-team-preset'
import { formatTeamAgentModelSummary } from './team-group-model-options'
import type {
  MultiModelTeamGroup,
  TeamBotEmployee,
  TeamGroupMemoryPaths
} from './multi-model-team-groups'

function agentLabel(agentId: string): string {
  const found = MULTI_MODEL_AGENT_OPTIONS.find((item) => item.id === agentId)
  return found ? found.label : agentId
}

export function renderTeamGroupSkillMarkdown(
  group: MultiModelTeamGroup,
  inGroupEmployees: readonly TeamBotEmployee[],
  memoryPaths?: TeamGroupMemoryPaths | null
): string {
  const commander = agentLabel(group.commanderAgent)
  const advisor = agentLabel(group.advisorAgent)
  const executor = agentLabel(group.executorAgent)
  const scopeGuard = group.projectDir
    ? `已物理隔离至项目目录 ${group.projectDir} 内（不写入全局目录），仅在打开该项目或显式点名 /${group.skillId} 时激活`
    : `仅当用户显式点名群组「${group.name}」或输入 /${group.skillId} 时激活`

  const sections: string[] = [
    '---',
    `name: ${group.skillId}`,
    `description: Coco 多模型协同群「${group.name}」（总指挥：${commander}｜军师：${advisor}｜执行：${executor}）。${scopeGuard}，严禁跨群串用。`,
    '---',
    '',
    `# Coco 多模型协同群规范：${group.name}`,
    '',
    '## 0. 触发边界与物理隔离（防串群）',
    `- **触发条件**：${scopeGuard}。`,
    `- **隔离红线**：严禁在其他目录或未点名本群时自动激活本规范，严禁把本群规则或记忆混入其他协同群组。`,
    ...(group.projectDir ? [`- **绑定项目目录**：\`${group.projectDir}\``] : []),
    ...(memoryPaths
      ? [
          `- **本群独立记忆库**：`,
          `  - 基线大纲：\`${memoryPaths.baselinePath}\``,
          `  - 滚动日志：\`${memoryPaths.stateLogPath}\``
        ]
      : []),
    '',
    '## 1. 在群 Bot 员工编排表',
    `- **核心三岗位**：总指挥 **${commander}**（\`${group.commanderAgent}\`）｜军师顾问 **${advisor}**（\`${group.advisorAgent}\`）｜执行与审查 **${executor}**（\`${group.executorAgent}\`）。`
  ]

  if (inGroupEmployees.length > 0) {
    for (const emp of inGroupEmployees) {
      const perm = emp.readOnly ? '只读分析（严禁改文件）' : '可改代码与执行验证'
      const modelSpec = formatTeamAgentModelSummary(emp.agentId, emp.modelId, emp.effort)
      const extraRule = emp.customRules.trim() ? `；专属规则：${emp.customRules.trim()}` : ''
      sections.push(
        `- **${emp.name}**（角色：${emp.roleTitle}｜模型：\`${modelSpec}\`｜权限：${perm}）：${emp.duties || '按群组指令协同处理'}${extraRule}`
      )
    }
  } else {
    sections.push('- 当前暂无额外自定义员工，按核心三岗位分工执行。')
  }

  if (group.rules.oneTurnAlignmentAndThreeQuestions) {
    sections.push(
      '',
      '## 2. 一轮合一对齐与三问法则前置',
      '- 第一轮回复内一次性给齐：① 简明复述目标/约束/交付物/量化验收标准；② 三问法则前置自查（这一行最顶尖的人会多做哪件用户没提的事 / 从哪份最原始代码或运行时环境核验 / 用什么真实测试数据自证）；③ 有决策分歧时用选择题一次问清，确认后一气呵成做到位。'
    )
  }

  if (group.rules.githubFirstReuse) {
    sections.push(
      '',
      '## 3. GitHub 优先复用适配',
      '- 新增或改造功能前，优先检索 GitHub 高星、高收藏、近期持续更新的开源方案；核验开源协议与合规性后直接改造适配，不闭门造轮子。'
    )
  }

  if (group.rules.aiComplianceAndSafety) {
    sections.push(
      '',
      '## 4. AI 合规与工程防爆红线',
      '- 凡涉及 Google / OpenAI / Anthropic 等模型接口或 CLI，严格遵守厂商 ToS，严禁逆向、伪造客户端身份或抓取未公开私有接口。',
      '- 严禁硬编码 API Key/Token；严禁同时并发叠加多个重型构建、全量 typecheck 或高 worker 测试；交付汇报严格区分「已实测通过」与「未验证」。'
    )
  }

  if (group.rules.projectMemoryLoop) {
    sections.push(
      '',
      '## 5. 群独立记忆防遗忘闭环',
      '- 任何实质修改前先读取本群 `BASELINE.md` 与 `STATE_LOG.md` 并报锚点（基线版本 + 最新记录编号）。',
      '- 每次修改完成后在 `STATE_LOG.md` 顶部倒序追加 1 条结构化记录，仅保留最近 10 条，超出归档至 `archive/STATE_LOG_YYYYMM.md`。'
    )
  }

  if (group.rules.dualDraftPlans) {
    sections.push(
      '',
      '## 6. 大方案双路独立出稿',
      `- 架构级任务由总指挥与军师顾问（**${advisor}**）各自独立出稿（互不剧透、军师严禁改文件），由总指挥核实代码后合并并标出分歧供负责人拍板。`
    )
  }

  if (group.rules.advisorCopyReview) {
    sections.push(
      '',
      '## 7. 界面文案与交互润色',
      `- 长文案、引导页、空状态与报错提示在总指挥出初版后，请 **${advisor}** 润色人话表达与交互引导，核实准确后采纳。`
    )
  }

  if (group.rules.twoTierCodeReview) {
    const depthText =
      group.rules.defaultReviewDepth === 'xhigh'
        ? '全量 xhigh 深审'
        : 'high（涉及钱、权限、对外发消息、关键写入时升 xhigh）'
    sections.push(
      '',
      '## 8. 合并前两级代码审查',
      `- 合并前由 **${executor}** 审查（深度：${depthText}，最多 ${group.rules.maxReviewRounds} 轮），严格区分**阻断级**与**建议级**，达上限仍未过交负责人拍板。`
    )
  }

  if (group.rules.hardenMistakesIntoChecks) {
    sections.push(
      '',
      '## 9. 错误沉淀为硬性检查',
      '- 被纠正一次或审查退回一条，在同一改动里沉淀为类型约束或守卫单测，杜绝同类问题复发。'
    )
  }

  if (group.rules.customBehaviorRules.trim()) {
    sections.push('', '## 10. 本群自定义行为规则', group.rules.customBehaviorRules.trim())
  }

  sections.push(
    '',
    '## 11. Coco 原生编排执行契约',
    '- 在 Coco 桌面端分派群内 Bot 员工子任务时，使用内置 `orchestration` 技能并显式指定目标员工对应的 `agent: <agentId>` 与只读/可写边界。',
    '- 跨宿主降级：若当前在**非 Coco 桌面端**（如外部 IDE 或独立终端）触发本技能，自动降级为当前宿主的原生子代理机制，严禁硬调用不可用的 `orca` 编排命令。',
    ''
  )

  return sections.join('\n')
}
