import { describe, expect, it } from 'vitest'
import {
  buildCrossModelRepairDraft,
  selectCrossModelReviewer,
  shouldAutoRepairFromReview,
  shouldAutoTriggerCrossModelReview
} from '../../shared/pipelines/cross-model-review-rules'
import {
  CROSS_MODEL_REVIEW_LIMITS,
  type CrossModelReviewRecord
} from '../../shared/pipelines/cross-model-review-types'
import type { PipelineModelOption } from '../../shared/pipelines/pipeline-types'
import {
  buildCrossModelReviewPrompt,
  parseCrossModelReviewOutput
} from './cross-model-review-prompt'

function makeModel(overrides: Partial<PipelineModelOption>): PipelineModelOption {
  return {
    id: 'cli:codex',
    label: 'Codex CLI',
    channel: 'cli',
    provider: 'openai',
    cliId: 'codex',
    cliCommand: 'codex',
    available: true,
    supportsWrite: true,
    modeNote: 'CLI',
    ...overrides
  }
}

describe('cross-model-review prompt & rules', () => {
  it('enforces context truncation guardrails and marks truncated sections', () => {
    const built = buildCrossModelReviewPrompt({
      request: {
        sessionKey: 's1',
        workDir: 'D:\\repo',
        targetMode: 'message',
        authorAgentId: 'claude',
        focus: 'code-defects',
        includeGitDiff: true,
        userPrompt: 'Q'.repeat(CROSS_MODEL_REVIEW_LIMITS.maxUserPromptChars + 120),
        assistantMarkdown: 'A'.repeat(CROSS_MODEL_REVIEW_LIMITS.maxAssistantChars + 500)
      },
      gitDiffText: 'D'.repeat(CROSS_MODEL_REVIEW_LIMITS.maxGitDiffChars + 300)
    })

    expect(built.gitDiffIncluded).toBe(true)
    expect(built.truncatedSections).toHaveLength(3)
    expect(built.prompt).toContain('严格只读')
    expect(built.prompt).toContain('已按只读上下文护栏截断')
  })

  it('parses fenced JSON review output and escalates verdict when P0 exists', () => {
    const parsed = parseCrossModelReviewOutput(`
\`\`\`json
{
  "verdict": "pass",
  "summary": "发现一处并发锁遗漏",
  "findings": [
    {
      "severity": "P0",
      "title": "未限制并发评审",
      "detail": "连续点击会拉起多个子进程",
      "suggestion": "按 workDir 加单并发锁"
    }
  ]
}
\`\`\`
`)
    expect(parsed.verdict).toBe('blocked')
    expect(parsed.findings).toHaveLength(1)
    expect(parsed.findings[0]?.severity).toBe('P0')
  })

  it('gracefully falls back to markdown line parsing when reviewer omits JSON', () => {
    const parsed = parseCrossModelReviewOutput(
      '评审结论：发现两处边界问题\n- [P1] 未处理空路径\n- [P2] 变量名可优化'
    )
    expect(parsed.verdict).toBe('changes-requested')
    expect(parsed.findings.map((f) => f.severity)).toEqual(['P1', 'P2'])
  })

  it('prefers different engine family and falls back with flag on single-engine Windows', () => {
    const claude = makeModel({
      id: 'cli:claude',
      label: 'Claude Code',
      provider: 'anthropic',
      cliId: 'claude',
      cliCommand: 'claude'
    })
    const codex = makeModel({ id: 'cli:codex', label: 'Codex CLI', cliId: 'codex' })
    const web = makeModel({
      id: 'web:gemini',
      label: 'Gemini Web',
      channel: 'web',
      provider: 'google'
    })

    const multi = selectCrossModelReviewer({
      models: [claude, codex, web],
      authorAgentId: 'claude'
    })
    expect(multi.selected?.id).toBe('cli:codex')
    expect(multi.sameEngineFallback).toBe(false)
    expect(multi.distinctEngineCount).toBe(2)

    const single = selectCrossModelReviewer({
      models: [claude, web],
      authorAgentId: 'claude'
    })
    expect(single.selected?.id).toBe('cli:claude')
    expect(single.sameEngineFallback).toBe(true)
    expect(single.distinctEngineCount).toBe(1)
  })

  it('applies 0-token local trigger rules and 1-round auto-repair fuse', () => {
    expect(
      shouldAutoTriggerCrossModelReview({
        guardMode: 'manual',
        isAutoRepairTurn: false,
        distinctEngineCount: 2,
        assistantMarkdown: `\`\`\`ts\n${'const x = 1\n'.repeat(20)}\`\`\``,
        hasGitDiff: true
      }).shouldTrigger
    ).toBe(false)

    expect(
      shouldAutoTriggerCrossModelReview({
        guardMode: 'auto-repair',
        isAutoRepairTurn: true,
        distinctEngineCount: 2,
        assistantMarkdown: `\`\`\`ts\n${'const x = 1\n'.repeat(20)}\`\`\``,
        hasGitDiff: true
      })
    ).toEqual({ shouldTrigger: false, reason: 'auto_repair_turn_fused' })

    expect(
      shouldAutoTriggerCrossModelReview({
        guardMode: 'smart-guard',
        isAutoRepairTurn: false,
        distinctEngineCount: 1,
        assistantMarkdown: `\`\`\`ts\n${'const x = 1\n'.repeat(20)}\`\`\``,
        hasGitDiff: true
      })
    ).toEqual({ shouldTrigger: false, reason: 'single_engine_paused' })

    expect(
      shouldAutoTriggerCrossModelReview({
        guardMode: 'smart-guard',
        isAutoRepairTurn: false,
        distinctEngineCount: 2,
        assistantMarkdown: 'git rebase 用于变基整理提交历史。',
        hasGitDiff: false
      })
    ).toEqual({ shouldTrigger: false, reason: 'casual_qa_skipped' })

    expect(
      shouldAutoTriggerCrossModelReview({
        guardMode: 'smart-guard',
        isAutoRepairTurn: false,
        distinctEngineCount: 2,
        assistantMarkdown: '已更新关键文件。',
        hasGitDiff: true
      })
    ).toEqual({ shouldTrigger: true, reason: 'workspace_diff_detected' })

    const baseRecord: CrossModelReviewRecord = {
      reviewId: 'cmr_1',
      sessionKey: 's1',
      workDir: 'D:\\repo',
      targetMode: 'message',
      authorAgentId: 'claude',
      reviewerModelId: 'cli:codex',
      reviewerLabel: 'Codex CLI',
      reviewerTransport: 'CLI 无头',
      focus: 'code-defects',
      includeGitDiff: true,
      triggeredAutomatically: true,
      sameEngineFallback: false,
      status: 'done',
      verdict: 'changes-requested',
      summary: '存在逻辑漏洞',
      findings: [
        {
          severity: 'P1',
          title: '未校验空数组',
          detail: '空输入会抛出 TypeError',
          suggestion: '增加长度守卫'
        }
      ],
      rawMarkdown: '',
      truncatedSections: [],
      gitDiffIncluded: true,
      workspaceClean: true,
      workspaceMutationWarning: null,
      failureClass: null,
      errorMessage: null,
      startedAt: 1,
      finishedAt: 2,
      durationMs: 100
    }

    expect(
      shouldAutoRepairFromReview({
        guardMode: 'auto-repair',
        record: baseRecord,
        autoRepairRoundsUsed: 0
      })
    ).toBe(true)

    expect(
      shouldAutoRepairFromReview({
        guardMode: 'auto-repair',
        record: baseRecord,
        autoRepairRoundsUsed: 1
      })
    ).toBe(false)

    expect(
      shouldAutoRepairFromReview({
        guardMode: 'auto-repair',
        record: {
          ...baseRecord,
          findings: [{ severity: 'P2', title: '命名可更短', detail: '', suggestion: '' }]
        },
        autoRepairRoundsUsed: 0
      })
    ).toBe(false)

    expect(buildCrossModelRepairDraft(baseRecord)).toContain('[P1] 未校验空数组')
  })
})
