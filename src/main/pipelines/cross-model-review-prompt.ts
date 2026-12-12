import {
  CROSS_MODEL_REVIEW_LIMITS,
  type CrossModelReviewFinding,
  type CrossModelReviewFocus,
  type CrossModelReviewRequest,
  type CrossModelReviewSeverity,
  type CrossModelReviewVerdict
} from '../../shared/pipelines/cross-model-review-types'

const FOCUS_INSTRUCTIONS: Record<CrossModelReviewFocus, string> = {
  'code-defects':
    '聚焦逻辑漏洞、边界异常、竞态与资源泄漏、Windows 路径/句柄问题与测试盲区，避免吹毛求疵的格式挑刺。',
  architecture:
    '聚焦模块边界、耦合与回归风险、状态机不变量、扩展性与错误降级路径，指出真正会导致返工的设计缺陷。',
  'fact-check':
    '聚焦事实准确性、接口/路径/API 是否存在幻觉、结论是否有代码证据支撑，明确列出未经证实的假设。'
}

function clampSection(
  text: string | undefined,
  maxChars: number,
  label: string,
  truncatedSections: string[]
): string {
  const trimmed = (text ?? '').trim()
  if (!trimmed) {
    return ''
  }
  if (trimmed.length <= maxChars) {
    return trimmed
  }
  truncatedSections.push(`${label}(已裁剪至 ${maxChars} 字)`)
  return `${trimmed.slice(0, maxChars)}\n\n...[已按只读上下文护栏截断，原文共 ${trimmed.length} 字]`
}

export function buildCrossModelReviewPrompt(params: {
  request: CrossModelReviewRequest
  gitDiffText: string
}): { prompt: string; truncatedSections: string[]; gitDiffIncluded: boolean } {
  const truncatedSections: string[] = []
  const userPrompt = clampSection(
    params.request.userPrompt,
    CROSS_MODEL_REVIEW_LIMITS.maxUserPromptChars,
    '用户原问',
    truncatedSections
  )
  const assistantMarkdown = clampSection(
    params.request.assistantMarkdown,
    CROSS_MODEL_REVIEW_LIMITS.maxAssistantChars,
    '助手答复',
    truncatedSections
  )
  const customSnippet = clampSection(
    params.request.customSnippet,
    CROSS_MODEL_REVIEW_LIMITS.maxAssistantChars,
    '待审片段',
    truncatedSections
  )
  const gitDiff = clampSection(
    params.gitDiffText,
    CROSS_MODEL_REVIEW_LIMITS.maxGitDiffChars,
    '工作区 git diff',
    truncatedSections
  )

  const sections: string[] = [
    [
      '# 角色与硬性红线',
      '你是一位独立的跨模型只读代码/方案评审专家。',
      '1. **严格只读**：禁止修改、创建、删除工作区中的任何文件，禁止执行写盘命令。',
      '2. **分级审查**：必须按严重度划分 `P0`（阻断/崩溃/安全/数据损坏）、`P1`（明确逻辑缺陷或边界遗漏）、`P2`（可选优化）。若无实质问题，直接判 `pass` 且 `findings` 为空数组，严禁为凑数强行挑刺。',
      `3. **本次评审视角**：${FOCUS_INSTRUCTIONS[params.request.focus]}`
    ].join('\n'),
    [
      '# 输出格式要求',
      '请先输出一个可被 JSON.parse 解析的 ```json 代码块（简体中文），结构严格如下：',
      '```json',
      '{',
      '  "verdict": "pass | changes-requested | blocked",',
      '  "summary": "1-2 句核心结论",',
      '  "findings": [',
      '    {',
      '      "severity": "P0 | P1 | P2",',
      '      "title": "简短明确的问题标题",',
      '      "detail": "触发条件与具体问题位置/证据",',
      '      "suggestion": "可直接执行的修补建议"',
      '    }',
      '  ]',
      '}',
      '```',
      '不要在代码块外重复粘贴冗长原文。'
    ].join('\n')
  ]

  if (params.request.targetMode === 'message') {
    if (userPrompt) {
      sections.push(`# 上一轮用户提问\n${userPrompt}`)
    }
    if (assistantMarkdown) {
      sections.push(
        `# 待评审的助手回复（作者：${params.request.authorAgentId}${params.request.authorModelName ? ` / ${params.request.authorModelName}` : ''}）\n${assistantMarkdown}`
      )
    }
  } else if (customSnippet) {
    sections.push(`# 待评审片段 / 终端输出\n${customSnippet}`)
  }

  if (gitDiff) {
    sections.push(`# 当前工作区只读 git diff 摘要\n\`\`\`diff\n${gitDiff}\n\`\`\``)
  }

  return {
    prompt: sections.join('\n\n'),
    truncatedSections,
    gitDiffIncluded: Boolean(gitDiff)
  }
}

function normalizeSeverity(raw: unknown): CrossModelReviewSeverity {
  const upper = String(raw ?? '')
    .trim()
    .toUpperCase()
  if (upper === 'P0' || upper === 'CRITICAL' || upper === 'BLOCKER') {
    return 'P0'
  }
  if (upper === 'P1' || upper === 'HIGH' || upper === 'MAJOR') {
    return 'P1'
  }
  return 'P2'
}

function normalizeVerdict(
  raw: unknown,
  findings: readonly CrossModelReviewFinding[]
): CrossModelReviewVerdict {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (value === 'pass' || value === 'approved' || value === 'ok') {
    return findings.some((f) => f.severity === 'P0') ? 'blocked' : 'pass'
  }
  if (value === 'blocked' || value === 'reject' || value === 'rejected') {
    return 'blocked'
  }
  if (value === 'changes-requested' || value === 'changes_requested' || value === 'warn') {
    return 'changes-requested'
  }
  if (findings.some((f) => f.severity === 'P0')) {
    return 'blocked'
  }
  if (findings.some((f) => f.severity === 'P1')) {
    return 'changes-requested'
  }
  return 'pass'
}

function extractJsonCandidate(rawOutput: string): string | null {
  const fenced = rawOutput.match(/```json\s*([\s\S]*?)```/i)
  if (fenced?.[1]) {
    return fenced[1].trim()
  }
  const firstBrace = rawOutput.indexOf('{')
  const lastBrace = rawOutput.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return rawOutput.slice(firstBrace, lastBrace + 1).trim()
  }
  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 优先解析约定 JSON；若评委输出自由 Markdown，则自动降级提取 P0/P1/P2 行并保留完整原文。 */
export function parseCrossModelReviewOutput(rawOutput: string): {
  verdict: CrossModelReviewVerdict
  summary: string
  findings: CrossModelReviewFinding[]
} {
  const cleaned = rawOutput.trim()
  if (!cleaned) {
    return {
      verdict: 'changes-requested',
      summary: '评委返回空输出，请查看日志或切换其他评委模型重试。',
      findings: []
    }
  }

  const candidate = extractJsonCandidate(cleaned)
  if (candidate) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      const root = isRecord(parsed) ? parsed : {}
      const findings: CrossModelReviewFinding[] = Array.isArray(root.findings)
        ? root.findings
            .map((item) => {
              const row = isRecord(item) ? item : {}
              const title = String(row.title ?? '').trim()
              const detail = String(row.detail ?? '').trim()
              const suggestion = String(row.suggestion ?? '').trim()
              if (!title && !detail) {
                return null
              }
              return {
                severity: normalizeSeverity(row.severity),
                title: title || detail.slice(0, 60),
                detail,
                suggestion
              }
            })
            .filter((item): item is CrossModelReviewFinding => item !== null)
        : []
      const summary = String(root.summary ?? '').trim()
      return {
        verdict: normalizeVerdict(root.verdict, findings),
        summary:
          summary ||
          (findings.length > 0
            ? `检出 ${findings.length} 条评审意见，请按严重度核查。`
            : '跨模型只读复核未发现阻断或明显缺陷。'),
        findings
      }
    } catch {
      // Fall through to markdown heuristic parser
    }
  }

  const fallbackFindings: CrossModelReviewFinding[] = []
  for (const line of cleaned.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:[-*]|\d+\.)?\s*\[?(P[012])\]?[:：\s-]+(.+)$/i)
    if (match) {
      fallbackFindings.push({
        severity: normalizeSeverity(match[1]),
        title: match[2].trim(),
        detail: '',
        suggestion: ''
      })
    }
  }
  const firstLine =
    cleaned
      .split(/\r?\n/)
      .map((line) => line.replace(/^#+\s*/, '').trim())
      .find((line) => line.length > 0 && !line.startsWith('```')) ?? '已完成跨模型只读评审。'

  return {
    verdict: normalizeVerdict(null, fallbackFindings),
    summary: firstLine.slice(0, 220),
    findings: fallbackFindings
  }
}
