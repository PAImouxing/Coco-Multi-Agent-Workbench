import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const __dirname = import.meta.dirname
export const REPO_ROOT = path.resolve(__dirname, '..', '..')
export const RELAY_STATE_PATH = path.join(__dirname, '.relay-state.json')
export const DEFAULT_RELAY_BRANCH = 'coco-relay/active'

export const DEFAULT_THRESHOLDS = {
  stageHandoff: 120_000,
  warn: 160_000,
  soft: 200_000,
  hard: 220_000
}

export function formatThresholdK(value, fallback) {
  const num = Number.isFinite(Number(value)) ? Number(value) : fallback
  return Math.round(num / 1000)
}

export function isRetiredRelayConversation(state, convId) {
  if (!convId || convId === 'default' || !state) {
    return false
  }
  if (state.lastConversationId === convId) {
    return true
  }
  return Boolean(state.retiredConversations && state.retiredConversations[convId])
}

export function isManagedRelayOwner(state, convId) {
  if (!state?.enabled || !convId || convId === 'default') {
    return false
  }
  if (state.ownerConversationId) {
    return state.ownerConversationId === convId
  }
  if (state.lastNewConversationId) {
    return state.lastNewConversationId === convId
  }
  return true
}

export const MAX_CONSECUTIVE_NO_PROGRESS = 2
export const MAX_CODEX_REVIEW_ROUNDS = 2
export const TERMINAL_PHASES = new Set(['completed', 'escalated', 'circuit_breaker'])

export function getDefaultAppDataDir() {
  return path.join(os.homedir(), '.gemini', 'antigravity')
}

export function getDefaultWorktreePath(repoRoot = REPO_ROOT) {
  const baseName = path.basename(path.resolve(repoRoot)) || 'coco'
  return path.resolve(repoRoot, '..', `${baseName}-relay-worktree`)
}

export function getTranscriptPath(conversationId, appDataDir = getDefaultAppDataDir()) {
  if (!conversationId || conversationId === 'default') {
    return null
  }
  return path.join(
    appDataDir,
    'brain',
    conversationId,
    '.system_generated',
    'logs',
    'transcript.jsonl'
  )
}

export function runGit(cwd, args, opts = {}) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024,
    timeout: opts.timeout ?? 15_000,
    shell: false
  })
}

export function isGitClean(cwd) {
  const status = runGit(cwd, ['status', '--porcelain=v1']).trim()
  return status.length === 0
}

/**
 * 从 Antigravity 本地 transcript.jsonl 尾部读取最新一条模型响应，
 * 提取精确上下文用量 (input_tokens + cache_read_tokens) 与完整模型档位 ID（含推理强度）。
 */
export function readConversationTelemetry(conversationId, opts = {}) {
  const appDataDir = opts.appDataDir ?? getDefaultAppDataDir()
  const transcriptPath = opts.transcriptPath ?? getTranscriptPath(conversationId, appDataDir)
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return null
  }
  try {
    const stat = fs.statSync(transcriptPath)
    const maxBytes = 256 * 1024
    const start = Math.max(0, stat.size - maxBytes)
    const length = stat.size - start
    if (length <= 0) {
      return null
    }
    const fd = fs.openSync(transcriptPath, 'r')
    let chunk = ''
    try {
      const buf = Buffer.allocUnsafe(length)
      fs.readSync(fd, buf, 0, length, start)
      chunk = buf.toString('utf8')
    } finally {
      fs.closeSync(fd)
    }

    const lines = chunk.split(/\r?\n/)
    // 若从文件中间截断，跳过可能不完整的首行
    const beginIdx = start > 0 ? 1 : 0
    for (let i = lines.length - 1; i >= beginIdx; i--) {
      const line = lines[i].trim()
      if (!line || !line.includes('"PLANNER_RESPONSE"')) {
        continue
      }
      try {
        const parsed = JSON.parse(line)
        if (parsed?.type !== 'PLANNER_RESPONSE') {
          continue
        }
        const inputTokens = Number(parsed.input_tokens ?? 0)
        const cacheReadTokens = Number(parsed.cache_read_tokens ?? 0)
        const outputTokens = Number(parsed.output_tokens ?? 0)
        const contextTokens =
          (Number.isFinite(inputTokens) ? inputTokens : 0) +
          (Number.isFinite(cacheReadTokens) ? cacheReadTokens : 0)
        const model =
          typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : null
        return {
          conversationId,
          stepIndex: typeof parsed.step_index === 'number' ? parsed.step_index : null,
          model,
          inputTokens,
          cacheReadTokens,
          outputTokens,
          contextTokens,
          transcriptPath
        }
      } catch {
        // 忽略尾部可能尚未 flush 完整的单行
      }
    }
  } catch {
    return null
  }
  return null
}

export function evaluateRelayThreshold(contextTokens, thresholds = DEFAULT_THRESHOLDS) {
  const warn = thresholds?.warn ?? DEFAULT_THRESHOLDS.warn
  const soft = thresholds?.soft ?? DEFAULT_THRESHOLDS.soft
  const hard = thresholds?.hard ?? DEFAULT_THRESHOLDS.hard
  if (!Number.isFinite(contextTokens) || contextTokens < warn) {
    return 'ok'
  }
  if (contextTokens < soft) {
    return 'warn'
  }
  if (contextTokens < hard) {
    return 'soft'
  }
  return 'hard'
}

export function extractTitleFromPlan(planPath) {
  try {
    if (!planPath || !fs.existsSync(planPath)) {
      return null
    }
    const text = fs.readFileSync(planPath, 'utf8')
    const match = text.match(/^\s*#\s+(.+?)\s*$/m)
    return match ? match[1].trim() : null
  } catch {
    return null
  }
}

export function extractStagesFromPlan(planPath, explicitStages = null) {
  const rawTitles = []
  if (Array.isArray(explicitStages) && explicitStages.length > 0) {
    for (const s of explicitStages) {
      const cleaned = String(s || '').trim()
      if (cleaned) {
        rawTitles.push(cleaned)
      }
    }
  } else if (typeof explicitStages === 'string' && explicitStages.trim()) {
    for (const s of explicitStages.split(/[,，;|]/)) {
      const cleaned = s.trim()
      if (cleaned) {
        rawTitles.push(cleaned)
      }
    }
  } else if (planPath && fs.existsSync(planPath)) {
    try {
      const text = fs.readFileSync(planPath, 'utf8')
      const checklistMatches = [...text.matchAll(/^\s*-\s*\[\s\]\s+(.+?)\s*$/gm)]
      for (const m of checklistMatches) {
        const cleaned = m[1].trim()
        if (cleaned) {
          rawTitles.push(cleaned)
        }
      }
      if (rawTitles.length === 0) {
        const headingMatches = [
          ...text.matchAll(
            /^\s*#{2,3}\s+(?:阶段|切片|Stage|Slice|Phase|Step)\s*[^:\r\n：]*[:：]?\s*(.*)$/gim
          )
        ]
        for (const m of headingMatches) {
          const cleaned = (m[0] || '').replace(/^\s*#{2,3}\s+/, '').trim()
          if (cleaned) {
            rawTitles.push(cleaned)
          }
        }
      }
    } catch {
      // 忽略读取异常，回退默认单阶段
    }
  }

  const titles = rawTitles.length > 0 ? rawTitles : ['核心实现与单测验证']
  return titles.map((title, idx) => ({
    id: `stage-${idx + 1}`,
    title,
    status: idx === 0 ? 'in_progress' : 'pending'
  }))
}

export function normalizeCodexReview(raw) {
  const maxRounds = Number.isFinite(Number(raw?.maxRounds))
    ? Math.max(1, Number(raw.maxRounds))
    : MAX_CODEX_REVIEW_ROUNDS
  const roundsUsed = Number.isFinite(Number(raw?.roundsUsed))
    ? Math.max(0, Number(raw.roundsUsed))
    : 0
  return {
    maxRounds,
    roundsUsed,
    blockingIssues: Array.isArray(raw?.blockingIssues) ? raw.blockingIssues.map(String) : [],
    status: raw?.status || 'pending'
  }
}

export function normalizeIsolation(raw, repoRoot = REPO_ROOT) {
  return {
    mode: raw?.mode === 'worktree' ? 'worktree' : 'in_place',
    baseBranch: raw?.baseBranch || null,
    baseCommit: raw?.baseCommit || null,
    branch: raw?.branch || DEFAULT_RELAY_BRANCH,
    worktreePath: raw?.worktreePath || getDefaultWorktreePath(repoRoot),
    fallbackReason: raw?.fallbackReason || null,
    merged: Boolean(raw?.merged),
    mergeStatus: raw?.mergeStatus || (raw?.mode === 'worktree' ? 'pending' : 'skipped_in_place')
  }
}

export function getActiveWorkDir(state, repoRoot = REPO_ROOT) {
  if (state?.isolation?.mode === 'worktree' && state.isolation.worktreePath) {
    return state.isolation.worktreePath
  }
  return repoRoot
}

export function readRelayState(statePath = RELAY_STATE_PATH, repoRoot = REPO_ROOT) {
  const defaults = {
    enabled: false,
    adHocActive: false,
    planPath: '',
    handoffPath: path.join(repoRoot, 'HANDOFF.md'),
    title: 'Coco 自动接力',
    lockedModel: null,
    phase: 'implementing',
    stages: [],
    codexReview: normalizeCodexReview(null),
    isolation: normalizeIsolation(null, repoRoot),
    relayCount: 1,
    consecutiveNoProgress: 0,
    lastRepoFp: null,
    lastPlanFp: null,
    lastHandoffFp: null,
    lastConversationId: null,
    lastNewConversationId: null,
    ownerConversationId: null,
    retiredConversations: {},
    activeDesktopTasks: [],
    activeSubagents: [],
    handedOffSubagents: [],
    notifiedLevels: {},
    stopRemindedConversations: {},
    stopPushesByConversation: {},
    thresholds: { ...DEFAULT_THRESHOLDS }
  }
  try {
    if (fs.existsSync(statePath)) {
      const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'))
      if (parsed && typeof parsed === 'object') {
        return {
          ...defaults,
          ...parsed,
          stages: Array.isArray(parsed.stages) ? parsed.stages : [],
          codexReview: normalizeCodexReview(parsed.codexReview),
          isolation: normalizeIsolation(parsed.isolation, repoRoot),
          ownerConversationId:
            typeof parsed.ownerConversationId === 'string' && parsed.ownerConversationId.trim()
              ? parsed.ownerConversationId.trim()
              : null,
          retiredConversations:
            parsed.retiredConversations && typeof parsed.retiredConversations === 'object'
              ? parsed.retiredConversations
              : {},
          activeDesktopTasks: Array.isArray(parsed.activeDesktopTasks)
            ? parsed.activeDesktopTasks
            : [],
          activeSubagents: Array.isArray(parsed.activeSubagents) ? parsed.activeSubagents : [],
          handedOffSubagents: Array.isArray(parsed.handedOffSubagents)
            ? parsed.handedOffSubagents
            : [],
          stopPushesByConversation:
            parsed.stopPushesByConversation && typeof parsed.stopPushesByConversation === 'object'
              ? parsed.stopPushesByConversation
              : {},
          thresholds: {
            ...DEFAULT_THRESHOLDS,
            ...parsed.thresholds
          }
        }
      }
    }
  } catch {
    // 损坏时回退干净默认态
  }
  return defaults
}

export function writeRelayState(state, statePath = RELAY_STATE_PATH) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true })
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8')
}

export function computeFileHash(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) {
      return null
    }
    return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').slice(0, 16)
  } catch {
    return null
  }
}

export function computeRepoSnapshot(repoRoot = REPO_ROOT) {
  try {
    const head = runGit(repoRoot, ['rev-parse', 'HEAD'], { timeout: 2000 }).trim()
    const status = runGit(repoRoot, ['status', '--porcelain=v1'], { timeout: 2000 })
    const diff = runGit(repoRoot, ['diff', 'HEAD'], { timeout: 2500 })
    return createHash('sha256')
      .update(`${head}\n---\n${status}\n---\n${diff}`)
      .digest('hex')
      .slice(0, 16)
  } catch {
    return null
  }
}

export function buildRelayPrompt({
  planPath,
  handoffPath,
  nextRound,
  summary,
  previousConversationId,
  state,
  adHoc = false,
  repoRoot = REPO_ROOT,
  desktopTasks = null,
  subagents = null
}) {
  const thresholds = state?.thresholds ?? DEFAULT_THRESHOLDS
  const stageK = formatThresholdK(thresholds.stageHandoff, DEFAULT_THRESHOLDS.stageHandoff)
  const warnK = formatThresholdK(thresholds.warn, DEFAULT_THRESHOLDS.warn)
  const softK = formatThresholdK(thresholds.soft, DEFAULT_THRESHOLDS.soft)
  const hardK = formatThresholdK(thresholds.hard, DEFAULT_THRESHOLDS.hard)
  const pendingDesktop = Array.isArray(desktopTasks)
    ? desktopTasks
    : Array.isArray(state?.activeDesktopTasks)
      ? state.activeDesktopTasks
      : []
  const pendingSubagents = Array.isArray(subagents)
    ? subagents
    : Array.isArray(state?.handedOffSubagents)
      ? state.handedOffSubagents
      : []

  const appendBackgroundHandoffLines = (lines) => {
    if (pendingDesktop.length > 0) {
      lines.push('【重要：后台 Gemini 桌面端未收单任务（收单前严禁同时改同一仓库代码）】')
      for (const task of pendingDesktop) {
        lines.push(
          `- task_id=${task.taskId}${task.dir ? ` | dir=${task.dir}` : ''}${task.summary ? ` | 摘要：${task.summary}` : ''} → 请先调用 geminidock-win:status(task_id="${task.taskId}") 查询进度与收单。`
        )
      }
    }
    if (pendingSubagents.length > 0) {
      lines.push('【重要：上一窗口遗留子代理（不会自动推送回新窗，请主动查状态捞结果）】')
      for (const sub of pendingSubagents) {
        lines.push(
          `- subagent=${sub.conversationId}${sub.role ? ` (${sub.role})` : ''}${sub.typeName ? ` [${sub.typeName}]` : ''}`
        )
      }
      lines.push(
        `请运行 \`node .agents/hooks/coco-relay.mjs subagents\` 一键查询旧子代理运行状态并直接捞取落盘结论（若写码子代理仍在运行，须等其结束后再动同一片代码）。`
      )
    }
  }

  if (adHoc || !planPath) {
    const lines = [
      `这是全窗口自动交接第 #${nextRound} 棒（上一窗口：${previousConversationId || '未知'}）。`,
      `请先只读以下文档，首行标明已核验 HANDOFF，然后直接承接剩余待办无缝继续执行：`,
      `1. 项目规则：${path.join(repoRoot, 'AGENTS.md')}`,
      `2. 最新交接与待办：${handoffPath}`
    ]
    appendBackgroundHandoffLines(lines)
    if (summary && summary.trim()) {
      lines.push(`上一棒交接摘要：${summary.trim()}`)
    }
    lines.push(
      `接力规则：若剩余任务全部完成，按极简 4 块汇报正常收工（无需建新窗）；中途达 ${warnK}k 提前收尾、${softK}k 收尾硬闸（禁开新活，仅放行已改文件收尾与单测检查）、${hardK}k 彻底封死，写清 ${handoffPath} 后运行 \`node .agents/hooks/coco-relay.mjs handoff --summary "剩余待办"\` 自动开下一棒新窗。`
    )
    return lines.join('\n')
  }
  const lines = [
    `这是自动接力第 #${nextRound} 棒（上一窗口：${previousConversationId || '未知'}）。`,
    `请先只读以下文档并严格按原始方案无缝继续推进，任务未全部完工前严禁停下来等用户回复“继续”：`,
    `1. 项目规则：${path.join(repoRoot, 'AGENTS.md')}`,
    `2. 原始总方案：${planPath}`,
    `3. 最新交接与待办：${handoffPath}`
  ]
  if (state) {
    const activeDir = getActiveWorkDir(state)
    lines.push(
      `当前施工目录：${activeDir}（模式：${state.isolation?.mode === 'worktree' ? `独立隔离区 ${state.isolation.branch}` : '当前目录就地分段'}）`
    )
    lines.push(
      `当前状态：phase=${state.phase}｜Codex 审查已用 ${state.codexReview?.roundsUsed ?? 0}/${state.codexReview?.maxRounds ?? MAX_CODEX_REVIEW_ROUNDS} 轮（无阻塞 bug 即放行，达上限硬熔断）`
    )
    if (Array.isArray(state.stages) && state.stages.length > 0) {
      lines.push('阶段进度：')
      for (const s of state.stages) {
        const mark =
          s.status === 'verified' ? '[已验]' : s.status === 'in_progress' ? '[进行中]' : '[待做]'
        lines.push(`- ${mark} ${s.id}: ${s.title}`)
      }
    }
  }
  appendBackgroundHandoffLines(lines)
  if (summary && summary.trim()) {
    lines.push(`上一棒交接摘要：${summary.trim()}`)
  }
  lines.push(
    `连跑要求：从当前未完成阶段继续干，每做完一小段立刻跑对应单测并调用 \`node .agents/hooks/coco-relay.mjs stage-done\`；阶段交界上下文已达 ${stageK}k+ 立刻执行 \`handoff\` 自动开新窗跑下一段，低于 ${stageK}k 直接同窗连跑；中途 ${warnK}k 预警（禁开新大活）、${softK}k 收尾硬闸（只放行已改文件收尾与验证检查）、${hardK}k 彻底封死，写清交接后立刻 \`handoff\`；全部阶段验完跑全量门禁与实拍（\`gate-pass\`）→ Codex 终审（\`record-review\`，最多 2 轮无阻塞即放行）→ 过关后执行 \`merge\` 零冲突自动合回主线（不自动提交/推送/发版）并向用户交付最终报告。`
  )
  return lines.join('\n')
}

export function buildThresholdHint(level, contextTokens, state) {
  const k = Math.round(contextTokens / 1000)
  const relayOn = Boolean(state?.enabled)
  const planPath = state?.planPath || '原始方案文档'
  const handoffPath = state?.handoffPath || path.join(REPO_ROOT, 'HANDOFF.md')
  const warnK = formatThresholdK(state?.thresholds?.warn, DEFAULT_THRESHOLDS.warn)
  const softK = formatThresholdK(state?.thresholds?.soft, DEFAULT_THRESHOLDS.soft)
  const hardK = formatThresholdK(state?.thresholds?.hard, DEFAULT_THRESHOLDS.hard)
  if (level === 'warn') {
    return relayOn
      ? `[Coco 自动接力 · ${warnK}k 预警] 当前真实上下文约 ${k}k。请不要再开新的大步骤或新派耗时子代理/桌面端任务，先把手上正在做的这一小步收尾，准备在 ${softK}k 收尾锁前将剩余待办写入 ${planPath} 与 ${handoffPath} 交接给下一窗口。`
      : `[Coco 上下文保护 · ${warnK}k 预警] 当前真实上下文约 ${k}k。请不要再开新大任务或新派耗时后台活，把手头这步收尾后更新 ${handoffPath} 准备换新窗口。`
  }
  if (level === 'soft') {
    return relayOn
      ? `[Coco 自动接力 · ${softK}k 收尾硬闸] 当前真实上下文约 ${k}k（已禁开新活，最晚 ${hardK}k 彻底封死）。当前仅放行读写本窗已改文件、跑单测/门禁验证、读验收截图、查/停后台任务与写交接；请立刻把手头这一步收干净，把剩余待办写清到 ${planPath} 与 ${handoffPath}，随后执行 \`node .agents/hooks/coco-relay.mjs handoff\` 自动开启下一棒新窗口。`
      : `[Coco 上下文保护 · ${softK}k 收尾硬闸] 当前真实上下文约 ${k}k（已禁开新活，最晚 ${hardK}k 彻底封死）。请立刻把手头这一步收干净并更新 ${handoffPath}；若仍有未完成任务，直接运行 \`node .agents/hooks/coco-relay.mjs handoff --summary "剩余待办"\` 自动开新窗续跑（若已全部完工则直接收工）。`
  }
  if (level === 'hard') {
    return relayOn
      ? `[Coco 自动接力 · ${hardK}k 绝对硬上限] 当前真实上下文已达 ${k}k！已彻底封死所有业务读写与常规命令，请立刻把最新进度与报错结论写入 ${planPath} 与 ${handoffPath}，执行 \`node .agents/hooks/coco-relay.mjs handoff\` 自动开新窗接力，并静默结束当前窗口。`
      : `[Coco 上下文保护 · ${hardK}k 绝对硬上限] 当前真实上下文已达 ${k}k！已彻底封死业务读写与常规命令，请立刻更新 ${handoffPath}；若仍有未完成任务，直接执行 \`node .agents/hooks/coco-relay.mjs handoff --summary "剩余待办"\` 自动开新窗续跑（若已全部完工则直接收工）。`
  }
  return null
}

export function buildZeroCacheHint(telemetry) {
  const k = Math.round((telemetry?.inputTokens ?? 0) / 1000)
  return `[Coco 缓存失效预警] 当前大窗口发生零缓存全价重算（非缓存输入约 ${k}k，缓存读取 0）。建议立刻收尾并换新窗口带交接续跑，避免在冷窗里继续硬烧额度。`
}
