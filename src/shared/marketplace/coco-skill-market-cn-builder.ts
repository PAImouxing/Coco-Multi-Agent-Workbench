import type { CocoSkillMarketItem, SkillMarketCategoryId } from './coco-marketplace-types'

export type InlineSkillSeed = {
  id: string
  name: string
  description: string
  category: Exclude<SkillMarketCategoryId, 'all'>
  sourceRepo?: string
  repoUrl?: string
  badge?: string
  featured?: boolean
  tags: string[]
  iconKey: string
  role: string
  steps: readonly string[]
  guardrails: readonly string[]
}

const DEFAULT_REPO_URL = 'https://github.com/PAImouxing/Coco-Multi-Agent-Workbench'

function buildInlineSkillMarkdown(seed: InlineSkillSeed): string {
  const safeDesc = seed.description.replace(/"/g, '\\"')
  const stepsBlock = seed.steps.map((step, index) => `${index + 1}. ${step}`).join('\n')
  const guardrailsBlock = seed.guardrails.map((rule) => `- ${rule}`).join('\n')
  return [
    '---',
    `name: ${seed.id}`,
    `description: "${safeDesc}"`,
    '---',
    '',
    `# ${seed.name}`,
    '',
    `你是${seed.role}。收到任务后按以下工作流执行：`,
    '',
    '## 执行步骤',
    stepsBlock,
    '',
    '## 交付约束',
    guardrailsBlock,
    ''
  ].join('\n')
}

export function makeInlineSkill(seed: InlineSkillSeed): CocoSkillMarketItem {
  return {
    id: seed.id,
    name: seed.name,
    description: seed.description,
    category: seed.category,
    sourceRepo: seed.sourceRepo ?? 'Coco 中文内置',
    repoUrl: seed.repoUrl ?? DEFAULT_REPO_URL,
    inlineContent: buildInlineSkillMarkdown(seed),
    badge: seed.badge,
    featured: seed.featured,
    tags: seed.tags,
    iconKey: seed.iconKey
  }
}
