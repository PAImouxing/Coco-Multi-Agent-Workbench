import { describe, expect, it } from 'vitest'
import {
  COCO_MULTI_MODEL_TEAM_SKILL_ID,
  MULTI_MODEL_TEAM_PRESET_TEMPLATES,
  normalizeMultiModelTeamPreset,
  renderMultiModelTeamSkillMarkdown
} from './multi-model-team-preset'

describe('multi-model-team-preset', () => {
  it('renders valid SKILL.md with YAML frontmatter and selected commander, advisor, and executor roles', () => {
    const preset = normalizeMultiModelTeamPreset({
      templateId: 'tri-model-gold',
      commanderAgent: 'claude',
      advisorAgent: 'antigravity',
      executorAgent: 'codex',
      dualDraftPlans: true,
      advisorCopyReview: true,
      twoTierCodeReview: true,
      maxReviewRounds: 2,
      defaultReviewDepth: 'high',
      hardenMistakesIntoChecks: true
    })

    const markdown = renderMultiModelTeamSkillMarkdown(preset)
    expect(markdown.startsWith('---\n')).toBe(true)
    expect(markdown).toContain(`name: ${COCO_MULTI_MODEL_TEAM_SKILL_ID}`)
    expect(markdown).toContain('description:')
    expect(markdown).toContain('Claude Code')
    expect(markdown).toContain('Antigravity (Gemini)')
    expect(markdown).toContain('非 Coco 桌面端')
    expect(markdown).toContain('Codex (GPT)')
    expect(markdown).toContain('大方案双路独立出稿')
    expect(markdown).toContain('最多 2 轮')
    expect(markdown).toContain('orchestration')
    expect(markdown).toContain('agent: antigravity')
    expect(markdown).toContain('agent: codex')
  })

  it('clamps maxReviewRounds into 1..5 and omits disabled strategy sections', () => {
    const lowClamped = normalizeMultiModelTeamPreset({
      maxReviewRounds: 0,
      dualDraftPlans: false,
      advisorCopyReview: false,
      twoTierCodeReview: true,
      hardenMistakesIntoChecks: false
    })
    expect(lowClamped.maxReviewRounds).toBe(1)

    const highClamped = normalizeMultiModelTeamPreset({
      maxReviewRounds: 99
    })
    expect(highClamped.maxReviewRounds).toBe(5)

    const markdown = renderMultiModelTeamSkillMarkdown(lowClamped)
    expect(markdown).not.toContain('大方案双路独立出稿')
    expect(markdown).not.toContain('文案与交互顾问')
    expect(markdown).not.toContain('错误沉淀为硬性检查')
  })

  it('falls back safely when persisted settings are missing or malformed', () => {
    const fallbackNull = normalizeMultiModelTeamPreset(null)
    const fallbackUndefined = normalizeMultiModelTeamPreset(undefined)
    expect(fallbackNull.commanderAgent.length).toBeGreaterThan(0)
    expect(fallbackNull.advisorAgent.length).toBeGreaterThan(0)
    expect(fallbackNull.executorAgent.length).toBeGreaterThan(0)
    expect(fallbackNull).toEqual(fallbackUndefined)
    expect(MULTI_MODEL_TEAM_PRESET_TEMPLATES.length).toBeGreaterThanOrEqual(2)
  })
})
