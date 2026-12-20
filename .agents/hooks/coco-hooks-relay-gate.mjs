import {
  DEFAULT_THRESHOLDS,
  evaluateRelayThreshold,
  formatThresholdK,
  isRetiredRelayConversation
} from './coco-relay.mjs'
import {
  extractEditedPaths,
  isDesktopControlOrReadCall,
  isDesktopNewTaskCall,
  isEditedInCurrentWindow,
  isRelayAllowedHardCommand,
  isRelayHandoffPath,
  isRelayInspectionImagePath,
  isRelayWrapUpCommand,
  readState
} from './coco-hooks-helpers.mjs'

/**
 * 评估已交接退休旧窗静默锁 + 200k 收尾硬闸 / 220k 绝对硬上限的工具前拦截决策。
 */
export function evaluateRelayToolGate({
  name,
  args,
  convId,
  relayState,
  activeWorkDir,
  repoRoot,
  statePath,
  getTelemetry
}) {
  if (convId === 'default') {
    return null
  }
  if (isRetiredRelayConversation(relayState, convId)) {
    const handedOffTo =
      relayState.retiredConversations?.[convId]?.handedOffTo ??
      relayState.lastNewConversationId ??
      '新窗口'
    const isAllowedStatusCheck =
      (name === 'run_command' &&
        /coco-relay\.mjs\s+(?:status|subagents)/i.test(String(args.CommandLine ?? ''))) ||
      (name === 'read_file' && isRelayHandoffPath(String(args.Path ?? ''), relayState, repoRoot))
    if (!isAllowedStatusCheck) {
      return {
        decision: 'deny',
        reason: `Coco 已交接旧窗静默锁：本窗口已交接给下一棒（${handedOffTo}），禁止继续操作或重复建窗。请直接静默结束，勿再调用工具。`
      }
    }
    return null
  }

  const telemetry = getTelemetry(convId)
  const level = telemetry
    ? evaluateRelayThreshold(telemetry.contextTokens, relayState.thresholds)
    : 'ok'
  if (!telemetry || (level !== 'soft' && level !== 'hard')) {
    return null
  }

  const k = Math.round(telemetry.contextTokens / 1000)
  const softK = formatThresholdK(relayState.thresholds?.soft, DEFAULT_THRESHOLDS.soft)
  const hardK = formatThresholdK(relayState.thresholds?.hard, DEFAULT_THRESHOLDS.hard)
  const nextStepHint = relayState.enabled
    ? '请立刻将剩余待办写入方案/交接文档并运行 `node .agents/hooks/coco-relay.mjs handoff` 开启下一棒。'
    : '请立刻更新 HANDOFF.md；若仍有未完成任务，请直接运行 `node .agents/hooks/coco-relay.mjs handoff --summary "剩余待办"` 自动开新窗续跑（若已全部完工则直接收工）。'

  if (
    name === 'manage_subagents' ||
    name === 'manage_task' ||
    isDesktopControlOrReadCall(name, args)
  ) {
    return { decision: 'allow' }
  }
  const tag = level === 'hard' ? `${hardK}k 硬止损拦截` : `${softK}k 收尾硬闸拦截`
  if (name === 'invoke_subagent') {
    return {
      decision: 'deny',
      reason: `Coco ${tag}（当前约 ${k}k）：禁止继续新派子代理。${nextStepHint}`
    }
  }
  if (isDesktopNewTaskCall(name, args)) {
    return {
      decision: 'deny',
      reason: `Coco ${tag}（当前约 ${k}k）：禁止继续新派 Gemini 桌面端写码或追问新活。${nextStepHint}`
    }
  }

  if (level === 'hard') {
    if (name === 'run_command') {
      if (!isRelayAllowedHardCommand(String(args.CommandLine ?? ''))) {
        return {
          decision: 'deny',
          reason: `Coco ${hardK}k 硬止损拦截（当前约 ${k}k）：禁止继续执行常规或检查命令。${nextStepHint}`
        }
      }
    } else if (name === 'mcp_agy-dart_fast_run_checks') {
      const cmds = Array.isArray(args.commands) ? args.commands : []
      if (
        cmds.length === 0 ||
        !cmds.every((c) => isRelayAllowedHardCommand(String(c?.command ?? '')))
      ) {
        return {
          decision: 'deny',
          reason: `Coco ${hardK}k 硬止损拦截（当前约 ${k}k）：禁止继续运行检查命令。${nextStepHint}`
        }
      }
    } else if (
      name === 'edit_file' ||
      name === 'write_file' ||
      name === 'mcp_agy-dart_fast_apply_edits'
    ) {
      const paths = extractEditedPaths(name, args)
      if (paths.length === 0 || !paths.every((p) => isRelayHandoffPath(p, relayState, repoRoot))) {
        return {
          decision: 'deny',
          reason: `Coco ${hardK}k 硬止损拦截（当前约 ${k}k）：禁止继续修改业务文件。${nextStepHint}`
        }
      }
    } else if (name === 'read_file') {
      if (
        !isRelayHandoffPath(typeof args.Path === 'string' ? args.Path : '', relayState, repoRoot)
      ) {
        return {
          decision: 'deny',
          reason: `Coco ${hardK}k 硬止损拦截（当前约 ${k}k）：禁止继续读取新源码文件。${nextStepHint}`
        }
      }
    } else if (
      name === 'mcp_agy-dart_fast_batch_search' ||
      name === 'mcp_agy-dart_fast_read_slices'
    ) {
      return {
        decision: 'deny',
        reason: `Coco ${hardK}k 硬止损拦截（当前约 ${k}k）：禁止继续批量搜索或切片读源码。${nextStepHint}`
      }
    }
    return null
  }

  // level === 'soft' (200k 收尾硬闸：禁开新活，仅放行已改文件收尾、验证检查、验收读图与交接)
  const state = readState(statePath)
  const conv = state.conversations?.[convId] ?? null
  if (name === 'run_command') {
    if (!isRelayWrapUpCommand(String(args.CommandLine ?? ''))) {
      return {
        decision: 'deny',
        reason: `Coco ${softK}k 收尾硬闸拦截（当前约 ${k}k）：已禁开新活，仅放行单测/类型检查/门禁、git diff 与交接命令。请收尾手头步骤后立刻交接（最晚 ${hardK}k 彻底封死）。${nextStepHint}`
      }
    }
  } else if (name === 'mcp_agy-dart_fast_run_checks') {
    const cmds = Array.isArray(args.commands) ? args.commands : []
    if (cmds.length === 0 || !cmds.every((c) => isRelayWrapUpCommand(String(c?.command ?? '')))) {
      return {
        decision: 'deny',
        reason: `Coco ${softK}k 收尾硬闸拦截（当前约 ${k}k）：已禁开新活，仅放行收尾验证类检查命令。${nextStepHint}`
      }
    }
  } else if (
    name === 'edit_file' ||
    name === 'write_file' ||
    name === 'mcp_agy-dart_fast_apply_edits'
  ) {
    const paths = extractEditedPaths(name, args)
    const allAllowed =
      paths.length > 0 &&
      paths.every(
        (p) =>
          isRelayHandoffPath(p, relayState, repoRoot) ||
          isEditedInCurrentWindow(p, conv, activeWorkDir, repoRoot)
      )
    if (!allAllowed) {
      return {
        decision: 'deny',
        reason: `Coco ${softK}k 收尾硬闸拦截（当前约 ${k}k）：禁止修改本窗口未动过的新文件（仅放行收尾本窗已改文件与更新交接文档）。${nextStepHint}`
      }
    }
  } else if (name === 'read_file') {
    const target = typeof args.Path === 'string' ? args.Path : ''
    const allowed =
      isRelayHandoffPath(target, relayState, repoRoot) ||
      isRelayInspectionImagePath(target) ||
      isEditedInCurrentWindow(target, conv, activeWorkDir, repoRoot)
    if (!allowed) {
      return {
        decision: 'deny',
        reason: `Coco ${softK}k 收尾硬闸拦截（当前约 ${k}k）：禁止继续读取未动过的新源码（仅放行交接文档、验收截图与本窗已改文件）。${nextStepHint}`
      }
    }
  } else if (
    name === 'mcp_agy-dart_fast_batch_search' ||
    name === 'mcp_agy-dart_fast_read_slices'
  ) {
    return {
      decision: 'deny',
      reason: `Coco ${softK}k 收尾硬闸拦截（当前约 ${k}k）：已禁开新活，禁止继续批量搜索或切片读新源码。${nextStepHint}`
    }
  }
  return null
}
