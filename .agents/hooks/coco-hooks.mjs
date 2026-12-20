import path from 'node:path'
import {
  CODEX_LEDGER_PATH,
  appendCodexLedgerEntry,
  extractCodexTokensUsed,
  parseCodexMeta
} from './codex-ledger.mjs'
import { runGit } from './coco-relay-state.mjs'
import {
  DEFAULT_THRESHOLDS,
  RELAY_STATE_PATH,
  TERMINAL_PHASES,
  buildThresholdHint,
  buildZeroCacheHint,
  evaluateRelayThreshold,
  getActiveWorkDir,
  isManagedRelayOwner,
  isRetiredRelayConversation,
  readConversationTelemetry,
  readRelayState,
  writeRelayState
} from './coco-relay.mjs'
import { evaluateRelayToolGate } from './coco-hooks-relay-gate.mjs'
import {
  COCO_DEV_LAUNCH_RE,
  GIT_NO_VERIFY_RE,
  OFFICIAL_ORCA_PATH_RE,
  ORCA_PROCESS_MUTATION_RE,
  REPO_ROOT,
  STATE_PATH,
  computeRepoFingerprint,
  computeScopedFingerprint,
  countChangedLinesForFiles,
  extractEditedPaths,
  isCodexDiffReviewCommand,
  isFormattableRepoTsFile,
  isHighRiskRepoPath,
  isLargeChangeState,
  isReadOnlySearchSegment,
  normalizeTrackedFilePath,
  readState,
  runOxfmtSingleFile,
  splitCommandSegments,
  trackBackgroundToolsOnPostUse,
  writeState
} from './coco-hooks-helpers.mjs'

export {
  computeRepoFingerprint,
  computeScopedFingerprint,
  countChangedLinesForFiles,
  isHighRiskRepoPath,
  isLargeChangeState
}

const __filename = import.meta.filename

export function evaluatePreToolUse(payload, opts = {}) {
  const repoRoot = opts.repoRoot ?? REPO_ROOT
  const relayStatePath = opts.relayStatePath ?? RELAY_STATE_PATH
  const getTelemetry = opts.getTelemetry ?? ((id) => readConversationTelemetry(id))
  const toolCall = payload?.toolCall ?? {}
  const name = String(toolCall.name ?? '')
  const args = toolCall.args ?? {}

  if (name === 'run_command') {
    const cmd = String(args.CommandLine ?? '')
    if (!cmd.trim()) {
      return { decision: 'allow' }
    }
    for (const segment of splitCommandSegments(cmd)) {
      if (isReadOnlySearchSegment(segment)) {
        continue
      }
      if (OFFICIAL_ORCA_PATH_RE.test(segment) || ORCA_PROCESS_MUTATION_RE.test(segment)) {
        return {
          decision: 'deny',
          reason: 'Coco 红线拦截：禁止访问、修改或启停正式版 Orca 目录及进程。'
        }
      }
      if (GIT_NO_VERIFY_RE.test(segment)) {
        return {
          decision: 'deny',
          reason: 'Coco 红线拦截：禁止使用 git --no-verify 绕过提交前门禁。'
        }
      }
      if (
        COCO_DEV_LAUNCH_RE.test(segment) &&
        (!cmd.includes('--user-data-dir') || !cmd.includes('ORCA_BACKGROUND_LAUNCH=1'))
      ) {
        return {
          decision: 'deny',
          reason:
            'Coco 红线拦截：开发态启动必须携带 --user-data-dir 与 ORCA_BACKGROUND_LAUNCH=1 隔离防抢焦。'
        }
      }
    }
  } else {
    for (const targetPath of extractEditedPaths(name, args)) {
      if (OFFICIAL_ORCA_PATH_RE.test(targetPath)) {
        return {
          decision: 'deny',
          reason: `Coco 红线拦截：禁止修改正式版 Orca 路径 (${targetPath})。`
        }
      }
    }
  }

  const statePath = opts.statePath ?? STATE_PATH
  const convId = String(payload?.conversationId || 'default')
  const relayState = readRelayState(relayStatePath, repoRoot)
  const activeWorkDir = getActiveWorkDir(relayState, repoRoot)

  if (
    name === 'run_command' &&
    relayState.enabled &&
    isCodexDiffReviewCommand(String(args.CommandLine ?? '')) &&
    relayState.codexReview.roundsUsed >= relayState.codexReview.maxRounds
  ) {
    return {
      decision: 'deny',
      reason: `Coco 防无限返工硬拦截：本任务 Codex 审查已达上限（${relayState.codexReview.roundsUsed}/${relayState.codexReview.maxRounds} 轮），严禁继续自动返稿，请直接将残余分歧交用户拍板。`
    }
  }

  const relayGate = evaluateRelayToolGate({
    name,
    args,
    convId,
    relayState,
    activeWorkDir,
    repoRoot,
    statePath,
    getTelemetry
  })
  if (relayGate) {
    return relayGate
  }

  return { decision: 'allow' }
}

export function handlePostToolUse(payload, opts = {}) {
  if (payload?.error) {
    return {}
  }
  const repoRoot = opts.repoRoot ?? REPO_ROOT
  const statePath = opts.statePath ?? STATE_PATH
  const relayStatePath = opts.relayStatePath ?? RELAY_STATE_PATH
  const ledgerPath = opts.ledgerPath ?? CODEX_LEDGER_PATH
  const relayState = readRelayState(relayStatePath, repoRoot)
  const activeWorkDir = getActiveWorkDir(relayState, repoRoot)
  const effectiveGetFingerprint =
    opts.getFingerprint ?? ((files) => computeScopedFingerprint(files, activeWorkDir))
  const formatFile = opts.formatFile ?? ((abs) => runOxfmtSingleFile(abs, activeWorkDir))
  const getTelemetry = opts.getTelemetry ?? ((id) => readConversationTelemetry(id))

  const convId = String(payload?.conversationId || 'default')
  const toolCall = payload?.toolCall ?? {}
  const name = String(toolCall.name ?? '')
  const args = toolCall.args ?? {}

  const state = readState(statePath)
  const conv = state.conversations[convId] ?? {
    dirtyCode: false,
    editedSrcFiles: [],
    editedAllFiles: [],
    highRiskTouched: false,
    lastBasicCheckFp: null,
    lastCheckCocoFp: null,
    lastCodexReviewFp: null,
    updatedAt: new Date().toISOString()
  }
  if (!Array.isArray(conv.editedSrcFiles)) {
    conv.editedSrcFiles = []
  }
  if (!Array.isArray(conv.editedAllFiles)) {
    conv.editedAllFiles = []
  }

  if (name === 'edit_file' || name === 'write_file' || name === 'mcp_agy-dart_fast_apply_edits') {
    const paths = extractEditedPaths(name, args)
    let touchedCode = false
    let touchedAny = false
    for (const p of paths) {
      const abs = path.resolve(repoRoot, p)
      const normTracked = normalizeTrackedFilePath(abs, activeWorkDir, repoRoot)
      if (normTracked && !conv.editedAllFiles.includes(normTracked)) {
        conv.editedAllFiles.push(normTracked)
        touchedAny = true
      }
      let rel = path.relative(activeWorkDir, abs)
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        rel = path.relative(repoRoot, abs)
      }
      const normalizedRel = rel ? rel.replace(/\\/g, '/') : ''
      const inSrc = Boolean(rel && !rel.startsWith('..') && /^src\//i.test(normalizedRel))
      const highRiskRoot = Boolean(
        rel &&
        !rel.startsWith('..') &&
        /^(?:(?:config\/)?electron-builder\.config\.cjs|package\.json)$/i.test(normalizedRel)
      )
      if (inSrc || highRiskRoot) {
        touchedCode = true
        if (!conv.editedSrcFiles.includes(normalizedRel)) {
          conv.editedSrcFiles.push(normalizedRel)
        }
        if (isHighRiskRepoPath(normalizedRel)) {
          conv.highRiskTouched = true
        }
      }
      if (isFormattableRepoTsFile(abs, activeWorkDir) || isFormattableRepoTsFile(abs, repoRoot)) {
        formatFile(abs)
      }
    }
    if (touchedCode || touchedAny) {
      if (touchedCode) {
        conv.dirtyCode = true
        conv.lastBasicCheckFp = null
        conv.lastCheckCocoFp = null
        conv.lastCodexReviewFp = null
      }
      conv.updatedAt = new Date().toISOString()
      state.conversations[convId] = conv
      writeState(state, statePath)
    }
  } else if (name === 'run_command') {
    const cmd = String(args.CommandLine ?? '')
    const isCheckCoco = /\bcheck:coco\b|coco-silent-gate\.mjs\s+--full/i.test(cmd)
    const isBasicCheck =
      isCheckCoco ||
      /\bgate:coco\b|\bvitest\b|\bpnpm\s+(?:run\s+)?test\b|\bnode\s+--test\b/i.test(cmd)
    const isCodexExec =
      /\bcodex\s+exec\b/i.test(cmd) && !/(?:--help|--version|\s-h(?:\s|$)|\s-V(?:\s|$))/i.test(cmd)
    if (isCodexExec) {
      const meta = parseCodexMeta(cmd)
      const tokensUsed = extractCodexTokensUsed(payload)
      appendCodexLedgerEntry(
        {
          conversationId: convId,
          ...meta,
          ok: !payload?.error,
          tokensUsed: Number.isFinite(tokensUsed) ? tokensUsed : null
        },
        ledgerPath
      )
    }
    const isCodexReview = isCodexDiffReviewCommand(cmd)
    if (isBasicCheck || isCheckCoco || isCodexReview) {
      const fp = effectiveGetFingerprint(conv.editedSrcFiles)
      if (fp) {
        if (isBasicCheck) {
          conv.lastBasicCheckFp = fp
        }
        if (isCheckCoco) {
          conv.lastCheckCocoFp = fp
        }
        if (isCodexReview) {
          conv.lastCodexReviewFp = fp
        }
        conv.updatedAt = new Date().toISOString()
        state.conversations[convId] = conv
        writeState(state, statePath)
      }
    }
  }

  // 自动追踪后台桌面端任务号与本窗内置子代理，供跨窗口交接无缝移交
  if (trackBackgroundToolsOnPostUse(name, args, payload, convId, relayState)) {
    writeRelayState(relayState, relayStatePath)
  }

  // 全窗口默认上下文监测（160k 提前预警 / 200k 收尾硬闸 / 220k 绝对硬上限）+ 大窗零缓存失效预警（覆盖读/写/搜/命令全工具）
  if (convId !== 'default' && !isRetiredRelayConversation(relayState, convId)) {
    const telemetry = getTelemetry(convId)
    if (telemetry) {
      const messages = []
      const level = evaluateRelayThreshold(telemetry.contextTokens, relayState.thresholds)
      if (level !== 'ok') {
        const prevLevel = relayState.notifiedLevels?.[convId] ?? null
        const shouldNotify = level === 'hard' || prevLevel !== level
        if (shouldNotify) {
          relayState.notifiedLevels = { ...relayState.notifiedLevels, [convId]: level }
          writeRelayState(relayState, relayStatePath)
          const hint = buildThresholdHint(level, telemetry.contextTokens, relayState)
          if (hint) {
            messages.push(hint)
          }
        }
      }
      // 大窗口突然发生零缓存全价重算预警（>=100k 上下文、缓存读取为 0、非缓存输入 >=80k）
      const isZeroCacheShock =
        telemetry.contextTokens >= 100_000 &&
        Number(telemetry.cacheReadTokens ?? 0) === 0 &&
        Number(telemetry.inputTokens ?? 0) >= 80_000
      if (isZeroCacheShock) {
        const stepKey = `${convId}:${telemetry.stepIndex ?? telemetry.inputTokens}`
        if (relayState.lastZeroCacheNotifiedKey !== stepKey) {
          relayState.lastZeroCacheNotifiedKey = stepKey
          writeRelayState(relayState, relayStatePath)
          messages.push(buildZeroCacheHint(telemetry))
        }
      }
      if (messages.length > 0) {
        return { systemMessage: messages.join('\n') }
      }
    }
  }
  return {}
}

function resolveHeadCommit(cwd) {
  try {
    return runGit(cwd, ['rev-parse', 'HEAD']).trim() || null
  } catch {
    return null
  }
}

function isCodexReviewCircuitBroken(relayState, activeWorkDir, getHeadCommit) {
  const review = relayState?.codexReview
  const maxRounds = Number(review?.maxRounds ?? 2)
  const roundsUsed = Number(review?.roundsUsed ?? 0)
  if (review?.status !== 'circuit_breaker' || maxRounds <= 0 || roundsUsed < maxRounds) {
    return false
  }
  const baseCommit = relayState?.isolation?.baseCommit
  if (typeof baseCommit === 'string' && baseCommit.trim()) {
    const head = (getHeadCommit ?? resolveHeadCommit)(activeWorkDir)
    // Require matching HEAD so a historical circuit breaker from an already-committed release never leaks into future work.
    return Boolean(head) && head === baseCommit.trim()
  }
  return true
}

export function evaluateStop(payload, opts = {}) {
  if (payload?.continuationActive === true) {
    return {}
  }
  if (payload?.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') {
    return {}
  }
  const repoRoot = opts.repoRoot ?? REPO_ROOT
  const statePath = opts.statePath ?? STATE_PATH
  const relayStatePath = opts.relayStatePath ?? RELAY_STATE_PATH
  const relayStateForScope = readRelayState(relayStatePath, repoRoot)
  const activeWorkDir = getActiveWorkDir(relayStateForScope, repoRoot)
  const getFingerprint =
    opts.getFingerprint ?? ((files) => computeScopedFingerprint(files, activeWorkDir))
  const getChangedLines =
    opts.getChangedLines ?? ((files) => countChangedLinesForFiles(files, activeWorkDir))
  const getTelemetry = opts.getTelemetry ?? ((id) => readConversationTelemetry(id))
  const convId = String(payload?.conversationId || 'default')
  // 已交接退休的旧窗口直接放行收工，彻底杜绝旧窗因未过收口门禁或被延迟子代理唤醒而原地卡死
  if (convId !== 'default' && isRetiredRelayConversation(relayStateForScope, convId)) {
    return {}
  }
  const telemetry = convId !== 'default' ? getTelemetry(convId) : null
  const contextTokens = telemetry?.contextTokens ?? null
  const level =
    contextTokens !== null
      ? evaluateRelayThreshold(contextTokens, relayStateForScope.thresholds)
      : 'ok'

  const state = readState(statePath)
  const conv = state.conversations[convId]
  // 若已触发绝对硬上限（220k），不再用收口门禁/Codex 审查把旧窗锁死，改为引导写交接后交给新窗验真
  if (conv && conv.dirtyCode && level !== 'hard') {
    const currentFp = getFingerprint(conv.editedSrcFiles)
    const changedLines = getChangedLines(conv.editedSrcFiles)
    const largeChange = isLargeChangeState(conv, changedLines)
    const missing = []
    if (largeChange) {
      if (!currentFp || conv.lastCheckCocoFp !== currentFp) {
        missing.push('全量门禁 `corepack pnpm check:coco`')
      }
      const skipCodexOnBreaker = isCodexReviewCircuitBroken(
        relayStateForScope,
        activeWorkDir,
        opts.getHeadCommit
      )
      if (!skipCodexOnBreaker && (!currentFp || conv.lastCodexReviewFp !== currentFp)) {
        missing.push('Codex (`gpt-6.3-astra`/`medium`) 审阅 `git diff`')
      }
    } else if (
      !currentFp ||
      (conv.lastBasicCheckFp !== currentFp && conv.lastCheckCocoFp !== currentFp)
    ) {
      missing.push('基础检查（`gate:coco` / 对应单测 / `check:coco`）')
    }

    if (missing.length > 0) {
      return {
        decision: 'continue',
        reason: `Coco 收口门禁拦截（${largeChange ? '大改' : '小改'}）：本轮修改了源码，当前最新变更指纹尚未完成 ${missing.join(' 与 ')}。请补齐后再收口。`
      }
    }

    conv.dirtyCode = false
    conv.editedSrcFiles = []
    conv.highRiskTouched = false
    state.conversations[convId] = conv
    writeState(state, statePath)
  }

  // 门禁已通过（或已撞 220k 硬上限跳过门禁锁死）：达到 200k/220k 且未交接时提醒自动开新窗；受管大改模式仅对主线拥有者窗口禁止提前停等用户打字
  const relayState = readRelayState(relayStatePath, repoRoot)
  if (convId !== 'default' && !isRetiredRelayConversation(relayState, convId)) {
    const shouldRemindHandoff = relayState.enabled
      ? level !== 'ok'
      : level === 'soft' || level === 'hard'
    if (shouldRemindHandoff && !relayState.stopRemindedConversations?.[convId]) {
      relayState.stopRemindedConversations = {
        ...relayState.stopRemindedConversations,
        [convId]: true
      }
      writeRelayState(relayState, relayStatePath)
      const k = Math.round(contextTokens / 1000)
      return {
        decision: 'continue',
        reason: relayState.enabled
          ? `Coco 自动接力提醒：当前上下文约 ${k}k，若方案仍有剩余待办，请确认已将后续事项写入 ${relayState.planPath} 与 ${relayState.handoffPath}，并运行 \`node .agents/hooks/coco-relay.mjs handoff\` 自动开启下一棒新窗口后再停止；若方案已全部做完，请运行 \`node .agents/hooks/coco-relay.mjs stop\`。`
          : `Coco 全窗口自动交接提醒：当前上下文已达 ${k}k，若本轮仍有未完成事项，请先将剩余待办写入 ${relayState.handoffPath} 并运行 \`node .agents/hooks/coco-relay.mjs handoff --summary "剩余待办"\` 自动开新窗续跑；若任务已全部做完，请直接结束汇报。`
      }
    }

    const hasManagedWorkflow =
      isManagedRelayOwner(relayState, convId) &&
      ((Array.isArray(relayState.stages) && relayState.stages.length > 0) ||
        ['final_gate', 'codex_review', 'ready_to_merge'].includes(relayState.phase))
    if (hasManagedWorkflow && !TERMINAL_PHASES.has(relayState.phase) && level === 'ok') {
      const pushCount = Number(relayState.stopPushesByConversation?.[convId] ?? 0)
      if (pushCount < 3) {
        relayState.stopPushesByConversation = {
          ...relayState.stopPushesByConversation,
          [convId]: pushCount + 1
        }
        writeRelayState(relayState, relayStatePath)
        const stageHandoffLimit =
          relayState.thresholds?.stageHandoff ?? DEFAULT_THRESHOLDS.stageHandoff
        if (Number.isFinite(contextTokens) && contextTokens >= stageHandoffLimit) {
          const k = Math.round(contextTokens / 1000)
          return {
            decision: 'continue',
            reason: `Coco 自动连跑拦截：任务尚未完工（当前 phase=${relayState.phase}），且上下文已达 ${k}k（超过 ${Math.round(stageHandoffLimit / 1000)}k 阶段交界线）。禁止停下来等用户打字，请立刻将最新进度写入 ${relayState.handoffPath} 并运行 \`node .agents/hooks/coco-relay.mjs handoff\` 自动开下一棒新窗继续干！`
          }
        }
        if (relayState.phase === 'implementing') {
          const cur =
            relayState.stages.find((s) => s.status === 'in_progress') ??
            relayState.stages.find((s) => s.status === 'pending')
          return {
            decision: 'continue',
            reason: `Coco 自动连跑拦截：仍有未完成阶段${cur ? `（当前：${cur.id} ${cur.title}）` : ''}，禁止提前停下来等用户打字回复！请继续完成当前阶段并跑对应单测后执行 \`node .agents/hooks/coco-relay.mjs stage-done\` 无缝推进。`
          }
        }
        if (relayState.phase === 'final_gate') {
          return {
            decision: 'continue',
            reason: `Coco 自动连跑拦截：全部开发阶段已验完，尚未过全量门禁，禁止停等用户回复！请跑全量门禁与实拍后执行 \`node .agents/hooks/coco-relay.mjs gate-pass\` 进入 Codex 终审。`
          }
        }
        if (relayState.phase === 'codex_review') {
          return {
            decision: 'continue',
            reason: `Coco 自动连跑拦截：尚未完成 Codex 终审放行（已用 ${relayState.codexReview.roundsUsed}/${relayState.codexReview.maxRounds} 轮，无阻塞 bug 即放行），禁止停等用户回复！请完成审查后执行 \`node .agents/hooks/coco-relay.mjs record-review --verdict <pass|block>\`。`
          }
        }
        if (relayState.phase === 'ready_to_merge') {
          return {
            decision: 'continue',
            reason: `Coco 自动连跑拦截：终审已放行，尚未合回主线！请立刻执行 \`node .agents/hooks/coco-relay.mjs merge\` 零冲突自动合回主线后再向用户提交最终汇报。`
          }
        }
      }
    }
  }
  return {}
}

async function main() {
  const mode = process.argv[2]
  let raw = ''
  for await (const chunk of process.stdin) {
    raw += chunk
  }
  let payload = {}
  if (raw.trim()) {
    try {
      payload = JSON.parse(raw)
    } catch {
      payload = {}
    }
  }
  let result = {}
  if (mode === 'pre-tool-use') {
    result = evaluatePreToolUse(payload)
  } else if (mode === 'post-tool-use') {
    result = handlePostToolUse(payload)
  } else if (mode === 'stop') {
    result = evaluateStop(payload)
  }
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch(() => {
    process.stdout.write('{}\n')
  })
}
