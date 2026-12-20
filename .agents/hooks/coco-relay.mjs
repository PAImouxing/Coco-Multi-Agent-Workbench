import path from 'node:path'
import {
  DEFAULT_RELAY_BRANCH,
  DEFAULT_THRESHOLDS,
  MAX_CODEX_REVIEW_ROUNDS,
  MAX_CONSECUTIVE_NO_PROGRESS,
  RELAY_STATE_PATH,
  REPO_ROOT,
  TERMINAL_PHASES,
  buildRelayPrompt,
  buildThresholdHint,
  buildZeroCacheHint,
  computeFileHash,
  computeRepoSnapshot,
  evaluateRelayThreshold,
  extractStagesFromPlan,
  extractTitleFromPlan,
  formatThresholdK,
  getActiveWorkDir,
  getDefaultAppDataDir,
  getDefaultWorktreePath,
  getTranscriptPath,
  isManagedRelayOwner,
  isRetiredRelayConversation,
  normalizeCodexReview,
  readConversationTelemetry,
  readRelayState,
  writeRelayState
} from './coco-relay-state.mjs'
import { mergeIsolationToMain, prepareIsolationWorktree } from './coco-relay-isolation.mjs'
import { runRelayCli } from './coco-relay-cli.mjs'
import {
  collectHandedOffSubagents,
  createNextConversation,
  inspectHandedOffSubagents,
  readSubagentResultFromTranscript,
  scanSubagentsFromTranscript
} from './coco-relay-subagents.mjs'

export {
  DEFAULT_RELAY_BRANCH,
  DEFAULT_THRESHOLDS,
  MAX_CODEX_REVIEW_ROUNDS,
  MAX_CONSECUTIVE_NO_PROGRESS,
  RELAY_STATE_PATH,
  REPO_ROOT,
  TERMINAL_PHASES,
  buildRelayPrompt,
  buildThresholdHint,
  buildZeroCacheHint,
  computeFileHash,
  computeRepoSnapshot,
  createNextConversation,
  evaluateRelayThreshold,
  extractStagesFromPlan,
  extractTitleFromPlan,
  formatThresholdK,
  getActiveWorkDir,
  getDefaultAppDataDir,
  getDefaultWorktreePath,
  getTranscriptPath,
  inspectHandedOffSubagents,
  isManagedRelayOwner,
  isRetiredRelayConversation,
  mergeIsolationToMain,
  prepareIsolationWorktree,
  readConversationTelemetry,
  readRelayState,
  readSubagentResultFromTranscript,
  scanSubagentsFromTranscript,
  writeRelayState
}

const __filename = import.meta.filename

export function startRelaySession(opts = {}) {
  const repoRoot = path.resolve(opts.repoRoot ?? REPO_ROOT)
  const statePath = opts.statePath ?? RELAY_STATE_PATH
  const planPath = opts.planPath ? path.resolve(repoRoot, String(opts.planPath)) : ''
  if (!planPath) {
    throw new Error('缺少 --plan <方案md路径>')
  }
  const handoffPath = opts.handoffPath
    ? path.resolve(repoRoot, String(opts.handoffPath))
    : path.join(repoRoot, 'HANDOFF.md')
  const planTitle = extractTitleFromPlan(planPath)
  const rawTitle = opts.title ? String(opts.title).trim() : ''
  const title = rawTitle || planTitle || path.basename(planPath, path.extname(planPath))

  const stages = extractStagesFromPlan(planPath, opts.stages)
  const isolation = prepareIsolationWorktree({
    repoRoot,
    worktreePath: opts.worktreePath,
    branch: opts.branch,
    noWorktree: opts.noWorktree
  })
  const activeDir = isolation.mode === 'worktree' ? isolation.worktreePath : repoRoot

  const env = opts.env ?? process.env
  const convId = opts.conversationId ?? env.ANTIGRAVITY_CONVERSATION_ID ?? ''
  const getTelemetry =
    opts.getTelemetry ?? ((id) => readConversationTelemetry(id, { appDataDir: opts.appDataDir }))
  const initialTelemetry = convId ? getTelemetry(convId) : null
  const lockedModel =
    (typeof opts.model === 'string' && opts.model.trim() ? opts.model.trim() : null) ??
    initialTelemetry?.model ??
    null

  const state = {
    enabled: true,
    adHocActive: false,
    planPath,
    handoffPath,
    title,
    lockedModel,
    phase: 'implementing',
    stages,
    codexReview: normalizeCodexReview({
      maxRounds: opts.maxReviewRounds ?? MAX_CODEX_REVIEW_ROUNDS
    }),
    isolation,
    relayCount: 1,
    consecutiveNoProgress: 0,
    lastRepoFp: computeRepoSnapshot(activeDir),
    lastPlanFp: computeFileHash(planPath),
    lastHandoffFp: computeFileHash(handoffPath),
    lastConversationId: null,
    lastNewConversationId: null,
    ownerConversationId: convId || null,
    retiredConversations: {},
    activeDesktopTasks: [],
    activeSubagents: [],
    handedOffSubagents: [],
    notifiedLevels: {},
    stopRemindedConversations: {},
    stopPushesByConversation: {},
    thresholds: {
      ...DEFAULT_THRESHOLDS,
      ...opts.thresholds
    }
  }
  writeRelayState(state, statePath)
  return state
}

export function completeCurrentStage(opts = {}) {
  const repoRoot = path.resolve(opts.repoRoot ?? REPO_ROOT)
  const statePath = opts.statePath ?? RELAY_STATE_PATH
  const env = opts.env ?? process.env
  const state = readRelayState(statePath, repoRoot)
  if (!state.enabled) {
    return { ok: false, status: 'disabled', reason: '自动接力未开启。' }
  }
  if (!Array.isArray(state.stages) || state.stages.length === 0) {
    state.phase = 'final_gate'
    writeRelayState(state, statePath)
    return {
      ok: true,
      status: 'all_stages_verified',
      phase: state.phase,
      nextAction: 'run_final_gate'
    }
  }

  let targetIdx = -1
  if (opts.stageId) {
    targetIdx = state.stages.findIndex((s) => s.id === opts.stageId)
  }
  if (targetIdx === -1) {
    targetIdx = state.stages.findIndex((s) => s.status === 'in_progress')
  }
  if (targetIdx === -1) {
    targetIdx = state.stages.findIndex((s) => s.status === 'pending')
  }
  if (targetIdx === -1) {
    state.phase = 'final_gate'
    writeRelayState(state, statePath)
    return {
      ok: true,
      status: 'all_stages_verified',
      phase: state.phase,
      nextAction: 'run_final_gate'
    }
  }

  state.stages[targetIdx] = {
    ...state.stages[targetIdx],
    status: 'verified',
    verifiedAt: new Date().toISOString(),
    ...(opts.note ? { note: String(opts.note) } : {})
  }

  const nextPendingIdx = state.stages.findIndex((s) => s.status === 'pending')
  const convId = opts.conversationId ?? env.ANTIGRAVITY_CONVERSATION_ID ?? ''
  if (convId) {
    state.ownerConversationId = convId
  }
  const getTelemetry =
    opts.getTelemetry ?? ((id) => readConversationTelemetry(id, { appDataDir: opts.appDataDir }))
  const telemetry = convId ? getTelemetry(convId) : null
  const contextTokens = telemetry?.contextTokens ?? null
  const stageHandoffLimit = state.thresholds?.stageHandoff ?? DEFAULT_THRESHOLDS.stageHandoff

  if (nextPendingIdx !== -1) {
    state.stages[nextPendingIdx] = { ...state.stages[nextPendingIdx], status: 'in_progress' }
    state.phase = 'implementing'
    writeRelayState(state, statePath)
    const shouldHandoff = Number.isFinite(contextTokens) && contextTokens >= stageHandoffLimit
    return {
      ok: true,
      status: 'stage_verified',
      completedStage: state.stages[targetIdx],
      nextStage: state.stages[nextPendingIdx],
      phase: state.phase,
      contextTokens,
      stageHandoffLimit,
      nextAction: shouldHandoff ? 'handoff' : 'continue_in_window',
      reason: shouldHandoff
        ? `阶段「${state.stages[targetIdx].title}」已验收，当前上下文约 ${Math.round(contextTokens / 1000)}k（已达 ${Math.round(stageHandoffLimit / 1000)}k 交界线），请立刻执行 handoff 自动开新窗跑下一阶段「${state.stages[nextPendingIdx].title}」。`
        : `阶段「${state.stages[targetIdx].title}」已验收，当前窗口仍轻，无需停等，直接同窗继续下一阶段「${state.stages[nextPendingIdx].title}」。`
    }
  }

  state.phase = 'final_gate'
  writeRelayState(state, statePath)
  return {
    ok: true,
    status: 'all_stages_verified',
    completedStage: state.stages[targetIdx],
    phase: state.phase,
    contextTokens,
    nextAction:
      Number.isFinite(contextTokens) && contextTokens >= stageHandoffLimit
        ? 'handoff'
        : 'run_final_gate',
    reason:
      '全部开发阶段已验收通过，请执行全量门禁与视觉实拍，通过后调用 gate-pass 进入 Codex 终审。'
  }
}

export function markFinalGatePassed(opts = {}) {
  const repoRoot = path.resolve(opts.repoRoot ?? REPO_ROOT)
  const statePath = opts.statePath ?? RELAY_STATE_PATH
  const state = readRelayState(statePath, repoRoot)
  if (!state.enabled) {
    return { ok: false, status: 'disabled', reason: '自动接力未开启。' }
  }
  const unfinished = state.stages.filter((s) => s.status !== 'verified')
  if (unfinished.length > 0) {
    return {
      ok: false,
      status: 'stages_incomplete',
      reason: `仍有 ${unfinished.length} 个阶段未通过分段验收（当前：${unfinished[0].title}），禁止跳过直接进终审。`
    }
  }
  const env = opts.env ?? process.env
  const convId = opts.conversationId ?? env.ANTIGRAVITY_CONVERSATION_ID ?? ''
  if (convId) {
    state.ownerConversationId = convId
  }
  state.phase = 'codex_review'
  writeRelayState(state, statePath)
  const reviewPrompt = buildCodexReviewPrompt(state, { highRisk: Boolean(opts.highRisk) })
  return {
    ok: true,
    status: 'ready_for_codex_review',
    phase: state.phase,
    roundsUsed: state.codexReview.roundsUsed,
    maxRounds: state.codexReview.maxRounds,
    reviewPrompt
  }
}

export function buildCodexReviewPrompt(state, opts = {}) {
  const review = normalizeCodexReview(state?.codexReview)
  if (review.roundsUsed >= review.maxRounds) {
    return null
  }
  const nextRound = review.roundsUsed + 1
  const workDir = getActiveWorkDir(state)
  const effortHint = opts.highRisk ? 'high（高危改动按需升档）' : 'medium（常规改动省额度档）'
  if (nextRound === 1) {
    return [
      `【Codex 终审第 1/${review.maxRounds} 轮 · 建议档位：${effortHint} · 审查目录：${workDir}】`,
      `硬性放行线：无阻塞 bug 即放行。`,
      `1. 只审查本轮 git diff 中会真正导致出错、崩溃、丢数据、越权、并发竞态或违背方案需求的阻塞项（P0/P1），一次报全。`,
      `2. 代码风格、命名偏好、过度防御性写法或极罕见边角料，一律归为“建议项（不阻断）”，绝不因此打回。`,
      `3. 若阻塞项为 0，请在首行明确写“结论：PASS（无阻塞 bug，放行）”。`
    ].join('\n')
  }
  const prevIssues =
    review.blockingIssues.length > 0
      ? review.blockingIssues.map((item, i) => `  ${i + 1}. ${item}`).join('\n')
      : '  （见上一轮记录的阻塞项）'
  return [
    `【Codex 纯增量复审第 ${nextRound}/${review.maxRounds} 轮（最终轮） · 审查目录：${workDir}】`,
    `硬性放行线：无阻塞 bug 即放行，严禁扩面新抓无关边角料！`,
    `仅核对以下上一轮阻塞项是否已修妥，以及修复本身是否引入新的致命崩溃：`,
    prevIssues,
    `若以上阻塞项均已修妥且无新致命问题，首行写“结论：PASS（放行）”；若仍未解决，列出残余项后本任务直接触发 2 轮熔断交人类拍板，不再继续返稿。`
  ].join('\n')
}

export function recordCodexReviewResult(opts = {}) {
  const repoRoot = path.resolve(opts.repoRoot ?? REPO_ROOT)
  const statePath = opts.statePath ?? RELAY_STATE_PATH
  const state = readRelayState(statePath, repoRoot)
  if (!state.enabled) {
    return { ok: false, status: 'disabled', reason: '自动接力未开启。' }
  }
  const verdict = String(opts.verdict || '').toLowerCase()
  if (verdict !== 'pass' && verdict !== 'block') {
    return { ok: false, status: 'invalid_verdict', reason: 'verdict 必须为 pass 或 block。' }
  }
  const issues = Array.isArray(opts.issues)
    ? opts.issues.map(String).filter(Boolean)
    : typeof opts.issues === 'string' && opts.issues.trim()
      ? opts.issues
          .split(/[;；\r\n]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : []

  const review = normalizeCodexReview(state.codexReview)
  review.roundsUsed += 1

  if (verdict === 'pass') {
    review.status = 'passed'
    review.blockingIssues = []
    state.codexReview = review
    state.phase = 'ready_to_merge'
    writeRelayState(state, statePath)
    return {
      ok: true,
      status: 'review_passed',
      roundsUsed: review.roundsUsed,
      maxRounds: review.maxRounds,
      phase: state.phase,
      nextAction: 'merge',
      reason: `Codex 终审第 ${review.roundsUsed}/${review.maxRounds} 轮已放行，请立刻执行 merge 自动合回主线。`
    }
  }

  review.blockingIssues = issues
  if (review.roundsUsed >= review.maxRounds) {
    review.status = 'circuit_breaker'
    state.codexReview = review
    state.phase = 'escalated'
    state.enabled = false
    writeRelayState(state, statePath)
    return {
      ok: false,
      status: 'review_circuit_breaker',
      roundsUsed: review.roundsUsed,
      maxRounds: review.maxRounds,
      blockingIssues: issues,
      phase: state.phase,
      nextAction: 'escalate_to_human',
      reason: `Codex 审查已达上限（${review.roundsUsed}/${review.maxRounds} 轮），触发防无限返工硬熔断！已停止自动打回，请将残余分歧直接呈报用户拍板。`
    }
  }

  review.status = 'needs_fix'
  state.codexReview = review
  const env = opts.env ?? process.env
  const convId = opts.conversationId ?? env.ANTIGRAVITY_CONVERSATION_ID ?? ''
  if (convId) {
    state.ownerConversationId = convId
  }
  state.phase = 'codex_review'
  writeRelayState(state, statePath)
  return {
    ok: true,
    status: 'needs_fix',
    roundsUsed: review.roundsUsed,
    maxRounds: review.maxRounds,
    blockingIssues: issues,
    phase: state.phase,
    nextAction: 'fix_blocking_and_rereview',
    reason: `Codex 首审报出阻塞项（第 ${review.roundsUsed}/${review.maxRounds} 轮），请集中修复阻塞项、重跑门禁后进入最终纯增量复审（第 ${review.roundsUsed + 1}/${review.maxRounds} 轮，禁扩面）。`
  }
}

export async function executeHandoff(opts = {}) {
  const statePath = opts.statePath ?? RELAY_STATE_PATH
  const repoRoot = opts.repoRoot ?? REPO_ROOT
  const env = opts.env ?? process.env
  const dryRun = Boolean(opts.dryRun)
  const summary = opts.summary ?? ''
  const fetchImpl = opts.fetchImpl ?? fetch
  const getTelemetry =
    opts.getTelemetry ??
    ((convId) => readConversationTelemetry(convId, { appDataDir: opts.appDataDir }))

  const state = readRelayState(statePath, repoRoot)
  const adHoc = !state.enabled
  const handoffPath = opts.handoffPath
    ? path.resolve(repoRoot, String(opts.handoffPath))
    : state.handoffPath || path.join(repoRoot, 'HANDOFF.md')
  const activeWorkDir = adHoc ? repoRoot : getActiveWorkDir(state, repoRoot)
  const getRepoFp = opts.getRepoFp ?? (() => computeRepoSnapshot(activeWorkDir))

  const currentConvId = opts.conversationId ?? env.ANTIGRAVITY_CONVERSATION_ID ?? ''
  if (currentConvId && isRetiredRelayConversation(state, currentConvId) && !opts.force) {
    const retiredInfo = state.retiredConversations?.[currentConvId]
    return {
      ok: true,
      status: 'already_handed_off',
      mode: adHoc ? 'adhoc' : 'managed',
      newConversationId: retiredInfo?.handedOffTo ?? state.lastNewConversationId,
      reason: '当前窗口已经触发过自动接力，跳过重复建窗。'
    }
  }

  const currentRepoFp = getRepoFp()
  const currentPlanFp = adHoc ? null : computeFileHash(state.planPath)
  const currentHandoffFp = computeFileHash(handoffPath)

  // 免方案模式按连续建窗链追踪进展，独立新窗口首次免方案交接默认重置链计数
  const isContinuingAdHocChain =
    adHoc &&
    Boolean(state.adHocActive) &&
    Boolean(currentConvId) &&
    state.lastNewConversationId === currentConvId
  const baseRelayCount = adHoc
    ? isContinuingAdHocChain
      ? (state.relayCount ?? 1)
      : 1
    : (state.relayCount ?? 1)
  const prevNoProgress = adHoc
    ? isContinuingAdHocChain
      ? (state.consecutiveNoProgress ?? 0)
      : 0
    : (state.consecutiveNoProgress ?? 0)

  let hasProgress = false
  if (adHoc) {
    if (!isContinuingAdHocChain) {
      hasProgress = true
    } else {
      const repoChanged = currentRepoFp !== null && currentRepoFp !== state.lastRepoFp
      const handoffChanged = currentHandoffFp !== null && currentHandoffFp !== state.lastHandoffFp
      hasProgress = repoChanged || handoffChanged
    }
  } else {
    // 受管大改模式无进展熔断只认实际施工目录代码实质变化，防止反复只改方案/交接文档绕过熔断
    const hasRepoProgress = currentRepoFp !== null && currentRepoFp !== state.lastRepoFp
    hasProgress = hasRepoProgress || (baseRelayCount === 1 && !state.lastRepoFp)
  }

  const nextNoProgress = hasProgress ? 0 : prevNoProgress + 1
  if (nextNoProgress >= MAX_CONSECUTIVE_NO_PROGRESS) {
    if (!dryRun) {
      state.enabled = false
      state.adHocActive = false
      state.phase = 'circuit_breaker'
      state.consecutiveNoProgress = nextNoProgress
      writeRelayState(state, statePath)
    }
    return {
      ok: false,
      status: 'circuit_breaker',
      mode: adHoc ? 'adhoc' : 'managed',
      reason: adHoc
        ? `连续 ${nextNoProgress} 个免方案交接窗口未检测到代码或 HANDOFF 进展，已触发防死循环熔断，请人工介入查看。`
        : `连续 ${nextNoProgress} 个窗口未检测到代码实质变化，已触发防死循环安全阀并暂停自动接力，请人工介入查看。`
    }
  }

  const telemetry = currentConvId ? getTelemetry(currentConvId) : null
  const explicitModel =
    typeof opts.model === 'string' && opts.model.trim() ? opts.model.trim() : null
  // 免方案模式直接继承当前窗口真实模型档位，避免误用历史旧大改残留的 lockedModel
  const inheritedModel = adHoc
    ? (explicitModel ?? telemetry?.model ?? undefined)
    : (explicitModel ?? state.lockedModel ?? telemetry?.model ?? undefined)
  const projectId = opts.projectId ?? env.ANTIGRAVITY_PROJECT_ID ?? undefined
  const nextRound = baseRelayCount + 1
  const explicitTitle =
    typeof opts.title === 'string' && opts.title.trim() ? opts.title.trim() : null
  const baseTitle = adHoc ? (explicitTitle ?? 'Coco 自动交接') : (explicitTitle ?? state.title)

  const handedOffSubagents = collectHandedOffSubagents(state, currentConvId, opts.appDataDir)
  const activeDesktopTasks = Array.isArray(state.activeDesktopTasks) ? state.activeDesktopTasks : []

  const requestBody = {
    title: `${baseTitle} [接力 #${nextRound}]`,
    tags: ['coco-relay'],
    prompt: [
      {
        text: buildRelayPrompt({
          planPath: adHoc ? '' : state.planPath,
          handoffPath,
          nextRound,
          summary,
          previousConversationId: currentConvId,
          state: adHoc ? null : state,
          adHoc,
          repoRoot,
          desktopTasks: activeDesktopTasks,
          subagents: handedOffSubagents
        })
      }
    ]
  }
  if (inheritedModel) {
    requestBody.model = inheritedModel
  }
  if (projectId && projectId !== 'outside-of-project') {
    requestBody.projectId = projectId
  }

  if (dryRun) {
    return {
      ok: true,
      status: 'dry_run',
      mode: adHoc ? 'adhoc' : 'managed',
      nextRound,
      inheritedModel: inheritedModel ?? null,
      contextTokens: telemetry?.contextTokens ?? null,
      requestBody
    }
  }

  const response = await createNextConversation(requestBody, env, fetchImpl)
  const newConvId = response?.conversation?.id ?? null

  state.adHocActive = adHoc
  state.handoffPath = handoffPath
  state.relayCount = nextRound
  state.consecutiveNoProgress = nextNoProgress
  state.lastRepoFp = currentRepoFp
  state.lastPlanFp = currentPlanFp
  state.lastHandoffFp = currentHandoffFp
  state.lastConversationId = currentConvId || null
  state.lastNewConversationId = newConvId
  if (!adHoc) {
    state.ownerConversationId = newConvId || null
  }
  if (currentConvId) {
    state.retiredConversations = {
      ...state.retiredConversations,
      [currentConvId]: {
        handedOffTo: newConvId,
        retiredAt: new Date().toISOString()
      }
    }
  }
  state.handedOffSubagents = handedOffSubagents
  state.activeSubagents = []
  if (!adHoc && inheritedModel && (!state.lockedModel || explicitModel)) {
    state.lockedModel = inheritedModel
  }
  writeRelayState(state, statePath)

  return {
    ok: true,
    status: 'created',
    mode: adHoc ? 'adhoc' : 'managed',
    nextRound,
    inheritedModel: inheritedModel ?? null,
    contextTokens: telemetry?.contextTokens ?? null,
    newConversationId: newConvId,
    activeDesktopTasks,
    handedOffSubagents,
    title: requestBody.title
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runRelayCli({
    buildCodexReviewPrompt,
    completeCurrentStage,
    executeHandoff,
    inspectHandedOffSubagents,
    markFinalGatePassed,
    recordCodexReviewResult,
    startRelaySession
  }).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  })
}
