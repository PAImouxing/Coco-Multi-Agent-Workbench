import {
  TERMINAL_PHASES,
  evaluateRelayThreshold,
  getActiveWorkDir,
  readConversationTelemetry,
  readRelayState,
  writeRelayState
} from './coco-relay-state.mjs'
import { mergeIsolationToMain } from './coco-relay-isolation.mjs'

function parseCliArgs(argv) {
  const parsed = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        parsed[key] = true
      } else {
        parsed[key] = next
        i++
      }
    } else {
      parsed._.push(token)
    }
  }
  return parsed
}

export async function runRelayCli(actions) {
  const {
    buildCodexReviewPrompt,
    completeCurrentStage,
    executeHandoff,
    inspectHandedOffSubagents,
    markFinalGatePassed,
    recordCodexReviewResult,
    startRelaySession
  } = actions
  const args = parseCliArgs(process.argv.slice(2))
  const cmd = args._[0]

  if (cmd === 'start') {
    if (!args.plan) {
      console.error(
        '用法：node .agents/hooks/coco-relay.mjs start --plan <方案md路径> [--title <标题>] [--stages "阶段1,阶段2"] [--no-worktree]'
      )
      process.exit(1)
    }
    const titleFromBase64 = args['title-base64']
      ? Buffer.from(String(args['title-base64']), 'base64').toString('utf8').trim()
      : ''
    const state = startRelaySession({
      planPath: String(args.plan),
      handoffPath: args.handoff ? String(args.handoff) : undefined,
      title: titleFromBase64 || (args.title ? String(args.title) : undefined),
      model: args.model ? String(args.model) : undefined,
      stages: args.stages ? String(args.stages) : undefined,
      noWorktree: Boolean(args['no-worktree'])
    })
    console.log(JSON.stringify({ ok: true, action: 'start', state }, null, 2))
    return
  }

  if (cmd === 'stage-done') {
    const res = completeCurrentStage({
      stageId: args.id ? String(args.id) : undefined,
      note: args.note ? String(args.note) : undefined
    })
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) {
      process.exit(1)
    }
    return
  }

  if (cmd === 'gate-pass') {
    const res = markFinalGatePassed({ highRisk: Boolean(args['high-risk']) })
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) {
      process.exit(1)
    }
    return
  }

  if (cmd === 'review-prompt') {
    const state = readRelayState()
    const prompt = buildCodexReviewPrompt(state, { highRisk: Boolean(args['high-risk']) })
    if (!prompt) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            status: 'review_limit_reached',
            reason: `Codex 审查已达上限（${state.codexReview.roundsUsed}/${state.codexReview.maxRounds} 轮），禁止继续返稿，请交用户拍板。`
          },
          null,
          2
        )
      )
      process.exit(1)
    }
    console.log(prompt)
    return
  }

  if (cmd === 'record-review') {
    const res = recordCodexReviewResult({
      verdict: args.verdict ? String(args.verdict) : '',
      issues: args.issues ? String(args.issues) : ''
    })
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) {
      process.exit(1)
    }
    return
  }

  if (cmd === 'merge') {
    const res = mergeIsolationToMain()
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) {
      process.exit(1)
    }
    return
  }

  if (cmd === 'stop') {
    const state = readRelayState()
    state.enabled = false
    state.adHocActive = false
    if (!TERMINAL_PHASES.has(state.phase)) {
      state.phase = 'completed'
    }
    writeRelayState(state)
    console.log(
      JSON.stringify(
        { ok: true, action: 'stop', relayCount: state.relayCount, phase: state.phase },
        null,
        2
      )
    )
    return
  }

  if (cmd === 'status') {
    const state = readRelayState()
    const convId = process.env.ANTIGRAVITY_CONVERSATION_ID ?? ''
    const telemetry = convId ? readConversationTelemetry(convId) : null
    const level = telemetry
      ? evaluateRelayThreshold(telemetry.contextTokens, state.thresholds)
      : 'unknown'
    console.log(
      JSON.stringify(
        {
          enabled: state.enabled,
          title: state.title,
          lockedModel: state.lockedModel,
          phase: state.phase,
          activeWorkDir: getActiveWorkDir(state),
          isolation: state.isolation,
          stages: state.stages,
          codexReview: state.codexReview,
          planPath: state.planPath,
          handoffPath: state.handoffPath,
          ownerConversationId: state.ownerConversationId,
          activeDesktopTasks: state.activeDesktopTasks,
          handedOffSubagents: state.handedOffSubagents,
          relayCount: state.relayCount,
          consecutiveNoProgress: state.consecutiveNoProgress,
          thresholds: state.thresholds,
          currentConversation: telemetry
            ? {
                conversationId: telemetry.conversationId,
                model: telemetry.model,
                contextTokens: telemetry.contextTokens,
                level
              }
            : null
        },
        null,
        2
      )
    )
    return
  }

  if (cmd === 'subagents') {
    const result = await inspectHandedOffSubagents({
      id: typeof args.id === 'string' ? args.id : undefined
    })
    console.log(JSON.stringify(result, null, 2))
    return
  }

  if (cmd === 'handoff') {
    const titleFromBase64 = args['title-base64']
      ? Buffer.from(String(args['title-base64']), 'base64').toString('utf8').trim()
      : ''
    const result = await executeHandoff({
      dryRun: Boolean(args['dry-run']),
      summary: typeof args.summary === 'string' ? args.summary : '',
      title: titleFromBase64 || (typeof args.title === 'string' ? args.title : undefined),
      handoffPath: typeof args.handoff === 'string' ? args.handoff : undefined,
      model: typeof args.model === 'string' ? args.model : undefined,
      force: Boolean(args.force)
    })
    console.log(JSON.stringify(result, null, 2))
    if (!result.ok) {
      process.exit(1)
    }
    return
  }

  console.error(
    '支持子命令：start | stage-done | gate-pass | review-prompt | record-review | merge | handoff | subagents | status | stop'
  )
  process.exit(1)
}
