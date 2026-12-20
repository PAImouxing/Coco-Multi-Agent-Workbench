import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  computeScopedFingerprint,
  evaluatePreToolUse,
  evaluateStop,
  handlePostToolUse
} from './coco-hooks.mjs'
import { summarizeCodexLedger } from './codex-ledger.mjs'
import {
  buildCodexReviewPrompt,
  completeCurrentStage,
  evaluateRelayThreshold,
  executeHandoff,
  markFinalGatePassed,
  readConversationTelemetry,
  readRelayState,
  recordCodexReviewResult,
  startRelaySession,
  writeRelayState
} from './coco-relay.mjs'

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'coco-relay-test-'))
}

test('evaluateRelayThreshold follows 160k warn / 200k soft / 220k hard', () => {
  assert.equal(evaluateRelayThreshold(0), 'ok')
  assert.equal(evaluateRelayThreshold(159_999), 'ok')
  assert.equal(evaluateRelayThreshold(160_000), 'warn')
  assert.equal(evaluateRelayThreshold(199_999), 'warn')
  assert.equal(evaluateRelayThreshold(200_000), 'soft')
  assert.equal(evaluateRelayThreshold(219_999), 'soft')
  assert.equal(evaluateRelayThreshold(220_000), 'hard')
  assert.equal(evaluateRelayThreshold(300_000), 'hard')
})

test('readConversationTelemetry parses exact context tokens and model with reasoning effort', () => {
  const dir = makeTempDir()
  const convId = 'conv-telemetry-1'
  const logDir = path.join(dir, 'brain', convId, '.system_generated', 'logs')
  fs.mkdirSync(logDir, { recursive: true })
  const transcriptPath = path.join(logDir, 'transcript.jsonl')
  fs.writeFileSync(
    transcriptPath,
    [
      JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: 'hi' }),
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-4-neon-medium',
        input_tokens: 12000,
        cache_read_tokens: 158500,
        output_tokens: 900
      }),
      JSON.stringify({ step_index: 2, type: 'GENERIC', content: 'tool result' })
    ].join('\n'),
    'utf8'
  )

  const telemetry = readConversationTelemetry(convId, { appDataDir: dir })
  assert.ok(telemetry)
  assert.equal(telemetry.model, 'gemini-4-neon-medium')
  assert.equal(telemetry.contextTokens, 170_500)
})

test('PostToolUse emits 160k/200k once per level and 220k repeatedly, Stop reminds once', () => {
  const dir = makeTempDir()
  const statePath = path.join(dir, 'state.json')
  const relayStatePath = path.join(dir, 'relay-state.json')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(planPath, '# Plan\n- [ ] step 1\n', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  writeRelayState(
    {
      enabled: true,
      planPath,
      handoffPath,
      title: '大重构方案',
      relayCount: 1,
      consecutiveNoProgress: 0,
      lastRepoFp: null,
      lastPlanFp: null,
      lastConversationId: null,
      lastNewConversationId: null,
      notifiedLevels: {},
      stopRemindedConversations: {}
    },
    relayStatePath
  )

  let fakeTokens = 150_000
  const opts = {
    repoRoot: dir,
    statePath,
    relayStatePath,
    getTelemetry: (id) => ({
      conversationId: id,
      model: 'gemini-4-neon-medium',
      contextTokens: fakeTokens
    })
  }

  // Below 160k: silent
  assert.deepEqual(
    handlePostToolUse(
      { conversationId: 'c1', toolCall: { name: 'run_command', args: { CommandLine: 'echo ok' } } },
      opts
    ),
    {}
  )

  // 160k warn: notifies once, second call silent
  fakeTokens = 165_000
  const rWarn1 = handlePostToolUse(
    { conversationId: 'c1', toolCall: { name: 'run_command', args: { CommandLine: 'echo 1' } } },
    opts
  )
  assert.match(rWarn1.systemMessage, /160k 预警/)
  assert.deepEqual(
    handlePostToolUse(
      { conversationId: 'c1', toolCall: { name: 'run_command', args: { CommandLine: 'echo 2' } } },
      opts
    ),
    {}
  )

  // 200k soft: notifies once
  fakeTokens = 210_000
  const rSoft = handlePostToolUse(
    { conversationId: 'c1', toolCall: { name: 'run_command', args: { CommandLine: 'echo 3' } } },
    opts
  )
  assert.match(rSoft.systemMessage, /200k 收尾硬闸/)

  // 220k hard: notifies every time
  fakeTokens = 222_000
  const rHard1 = handlePostToolUse(
    { conversationId: 'c1', toolCall: { name: 'run_command', args: { CommandLine: 'echo 4' } } },
    opts
  )
  const rHard2 = handlePostToolUse(
    { conversationId: 'c1', toolCall: { name: 'run_command', args: { CommandLine: 'echo 5' } } },
    opts
  )
  assert.match(rHard1.systemMessage, /220k 绝对硬上限/)
  assert.match(rHard2.systemMessage, /220k 绝对硬上限/)

  // Stop hook reminds once then allows stop
  const stop1 = evaluateStop({ conversationId: 'c1', terminationReason: 'NO_TOOL_CALL' }, opts)
  assert.equal(stop1.decision, 'continue')
  assert.match(stop1.reason, /coco-relay\.mjs handoff/)
  const stop2 = evaluateStop({ conversationId: 'c1', terminationReason: 'NO_TOOL_CALL' }, opts)
  assert.deepEqual(stop2, {})
})

test('executeHandoff inherits model+effort, prevents duplicate handoff, and trips circuit breaker on 2 no-progress rounds', async () => {
  const dir = makeTempDir()
  const relayStatePath = path.join(dir, 'relay-state.json')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(planPath, '# Plan\n- [ ] A\n- [ ] B\n', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  writeRelayState(
    {
      enabled: true,
      planPath,
      handoffPath,
      title: 'Coco V2 改造',
      relayCount: 1,
      consecutiveNoProgress: 0,
      lastRepoFp: 'fp-0',
      lastPlanFp: 'plan-0',
      lastConversationId: null,
      lastNewConversationId: null,
      notifiedLevels: {},
      stopRemindedConversations: {}
    },
    relayStatePath
  )

  const sentBodies = []
  const fakeFetch = async (_url, init) => {
    sentBodies.push(JSON.parse(init.body))
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ conversation: { id: `new-conv-${sentBodies.length}` } })
    }
  }

  const env = {
    ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999',
    ANTIGRAVITY_CSRF_TOKEN: 'csrf-test',
    ANTIGRAVITY_PROJECT_ID: 'proj-coco'
  }

  // Round 1 -> 2 with progress
  const res1 = await executeHandoff({
    statePath: relayStatePath,
    repoRoot: dir,
    env,
    conversationId: 'conv-1',
    summary: '已完成步骤 A',
    fetchImpl: fakeFetch,
    getRepoFp: () => 'fp-1',
    getTelemetry: () => ({ model: 'gemini-4-neon-medium', contextTokens: 195_000 })
  })
  assert.equal(res1.ok, true)
  assert.equal(res1.status, 'created')
  assert.equal(res1.nextRound, 2)
  assert.equal(res1.inheritedModel, 'gemini-4-neon-medium')
  assert.equal(sentBodies[0].model, 'gemini-4-neon-medium')
  assert.equal(sentBodies[0].projectId, 'proj-coco')
  assert.equal(sentBodies[0].title, 'Coco V2 改造 [接力 #2]')
  assert.match(sentBodies[0].prompt[0].text, /PLAN\.md/)
  assert.match(sentBodies[0].prompt[0].text, /HANDOFF\.md/)

  // Same conversationId cannot trigger duplicate handoff
  const dup = await executeHandoff({
    statePath: relayStatePath,
    repoRoot: dir,
    env,
    conversationId: 'conv-1',
    fetchImpl: fakeFetch,
    getRepoFp: () => 'fp-1',
    getTelemetry: () => ({ model: 'gemini-4-neon-medium', contextTokens: 205_000 })
  })
  assert.equal(dup.status, 'already_handed_off')
  assert.equal(sentBodies.length, 1)

  // Round 2 -> 3 with NO progress (consecutiveNoProgress becomes 1, allowed once)
  const res2 = await executeHandoff({
    statePath: relayStatePath,
    repoRoot: dir,
    env,
    conversationId: 'conv-2',
    fetchImpl: fakeFetch,
    getRepoFp: () => 'fp-1',
    getTelemetry: () => ({ model: 'gemini-4-neon-medium', contextTokens: 185_000 })
  })
  assert.equal(res2.ok, true)
  assert.equal(res2.nextRound, 3)

  // Round 3 -> 4 with NO progress again (consecutiveNoProgress reaches 2 -> circuit breaker!)
  const res3 = await executeHandoff({
    statePath: relayStatePath,
    repoRoot: dir,
    env,
    conversationId: 'conv-3',
    fetchImpl: fakeFetch,
    getRepoFp: () => 'fp-1',
    getTelemetry: () => ({ model: 'gemini-4-neon-medium', contextTokens: 190_000 })
  })
  assert.equal(res3.ok, false)
  assert.equal(res3.status, 'circuit_breaker')
  assert.equal(readRelayState(relayStatePath).enabled, false)
})

test('PreToolUse hard-blocks non-handoff reads/edits/commands at >=220k while allowing handoff flow', () => {
  const dir = makeTempDir()
  const relayStatePath = path.join(dir, 'relay-state.json')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(planPath, '# Plan\n', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  writeRelayState(
    {
      enabled: true,
      planPath,
      handoffPath,
      title: '220k 硬拦截测试',
      relayCount: 1,
      consecutiveNoProgress: 0,
      lastRepoFp: null,
      lastPlanFp: null,
      lastConversationId: null,
      lastNewConversationId: null,
      notifiedLevels: {},
      stopRemindedConversations: {}
    },
    relayStatePath
  )

  let tokens = 199_000
  const opts = {
    repoRoot: dir,
    relayStatePath,
    getTelemetry: (id) => ({
      conversationId: id,
      model: 'gemini-4-neon-medium',
      contextTokens: tokens
    })
  }

  // 199k (warn): regular source read & edit allowed
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: { name: 'read_file', args: { Path: path.join(dir, 'src/a.ts') } }
      },
      opts
    ).decision,
    'allow'
  )

  // 220k (hard): blocks source read, source edit, batch search, and test/check commands
  tokens = 220_000
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: { name: 'read_file', args: { Path: path.join(dir, 'src/a.ts') } }
      },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: { name: 'edit_file', args: { Path: path.join(dir, 'src/a.ts') } }
      },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-hard', toolCall: { name: 'mcp_agy-dart_fast_batch_search', args: {} } },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: { name: 'run_command', args: { CommandLine: 'pnpm test' } }
      },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: { name: 'run_command', args: { CommandLine: 'corepack pnpm check:coco' } }
      },
      opts
    ).decision,
    'deny'
  )

  // 220k (hard): ALLOWS updating plan/handoff and running coco-relay handoff / git status
  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-hard', toolCall: { name: 'edit_file', args: { Path: planPath } } },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-hard', toolCall: { name: 'edit_file', args: { Path: handoffPath } } },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: {
          name: 'run_command',
          args: { CommandLine: 'node .agents/hooks/coco-relay.mjs handoff' }
        }
      },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-hard',
        toolCall: { name: 'run_command', args: { CommandLine: 'git status' } }
      },
      opts
    ).decision,
    'allow'
  )
})

test('Non-relay window still enforces 160k/200k/220k protection, zero-cache warning, line-count escalation, scoped fingerprint, and codex ledger', () => {
  const dir = makeTempDir()
  const srcDir = path.join(dir, 'src')
  fs.mkdirSync(srcDir, { recursive: true })
  const bigSingleFile = path.join(srcDir, 'big-refactor.ts')
  const unrelatedFile = path.join(srcDir, 'unrelated.ts')
  fs.writeFileSync(bigSingleFile, 'export const x = 1\n'.repeat(120), 'utf8')
  fs.writeFileSync(unrelatedFile, 'export const y = 1\n', 'utf8')

  const statePath = path.join(dir, 'state.json')
  const relayStatePath = path.join(dir, 'relay-state.json') // does NOT exist -> relay disabled
  const ledgerPath = path.join(dir, 'codex-ledger.jsonl')

  // 1. Even with relay disabled, >=220k hard-blocks regular source read
  const blockedNoRelay = evaluatePreToolUse(
    { conversationId: 'c-plain', toolCall: { name: 'read_file', args: { Path: bigSingleFile } } },
    {
      repoRoot: dir,
      relayStatePath,
      getTelemetry: () => ({
        conversationId: 'c-plain',
        contextTokens: 225_000,
        inputTokens: 5_000,
        cacheReadTokens: 220_000
      })
    }
  )
  assert.equal(blockedNoRelay.decision, 'deny')
  assert.match(blockedNoRelay.reason, /220k 硬止损拦截/)

  // 2. Large window sudden zero-cache shock triggers warning in PostToolUse
  const zeroCacheRes = handlePostToolUse(
    {
      conversationId: 'c-shock',
      toolCall: { name: 'run_command', args: { CommandLine: 'echo hi' } }
    },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      ledgerPath,
      getTelemetry: () => ({
        conversationId: 'c-shock',
        stepIndex: 42,
        contextTokens: 130_000,
        inputTokens: 130_000,
        cacheReadTokens: 0
      })
    }
  )
  assert.match(zeroCacheRes.systemMessage, /零缓存全价重算/)

  // 3. Single file with >80 changed lines escalates to large change (requires check:coco + Codex)
  const opts = {
    repoRoot: dir,
    statePath,
    relayStatePath,
    ledgerPath,
    getTelemetry: () => ({
      conversationId: 'c-big',
      contextTokens: 50_000,
      inputTokens: 2_000,
      cacheReadTokens: 48_000
    })
  }
  handlePostToolUse(
    { conversationId: 'c-big', toolCall: { name: 'edit_file', args: { Path: bigSingleFile } } },
    opts
  )
  const bigBlocked = evaluateStop(
    { conversationId: 'c-big', terminationReason: 'NO_TOOL_CALL' },
    opts
  )
  assert.equal(bigBlocked.decision, 'continue')
  assert.match(bigBlocked.reason, /大改/)
  assert.match(bigBlocked.reason, /Codex/)

  // 4. Scoped fingerprint stays valid even when unrelated file changes; Codex exec writes ledger
  const fpBefore = computeScopedFingerprint(['src/big-refactor.ts'], dir)
  fs.writeFileSync(unrelatedFile, 'export const y = 999\n', 'utf8')
  const fpAfterUnrelated = computeScopedFingerprint(['src/big-refactor.ts'], dir)
  assert.equal(fpBefore, fpAfterUnrelated)

  handlePostToolUse(
    {
      conversationId: 'c-big',
      toolCall: { name: 'run_command', args: { CommandLine: 'corepack pnpm check:coco' } }
    },
    opts
  )
  handlePostToolUse(
    {
      conversationId: 'c-big',
      result: 'tokens used\n12,345\n',
      toolCall: {
        name: 'run_command',
        args: {
          CommandLine:
            'codex exec -s workspace-write --ephemeral -m gpt-6.3-astra -c model_reasoning_effort="medium" "review git diff"'
        }
      }
    },
    opts
  )
  assert.deepEqual(
    evaluateStop({ conversationId: 'c-big', terminationReason: 'NO_TOOL_CALL' }, opts),
    {}
  )

  const summary = summarizeCodexLedger(ledgerPath, 7)
  assert.equal(summary.totalCalls, 1)
  assert.equal(summary.byCategory.review, 1)
  assert.equal(summary.byModel['gpt-6.3-astra/medium'], 1)
  assert.equal(summary.totalTokensUsed, 12345)
})

test('Stage machine, 120k boundary handoff, no-early-stop enforcement, and 2-round Codex review circuit breaker', () => {
  const dir = makeTempDir()
  const relayStatePath = path.join(dir, 'relay-state.json')
  const statePath = path.join(dir, 'hooks-state.json')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(
    planPath,
    '# 中文标题无乱码验证\n\n- [ ] 阶段一：核心逻辑\n- [ ] 阶段二：界面接入\n- [ ] 阶段三：补齐单测\n',
    'utf8'
  )
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  const started = startRelaySession({
    repoRoot: dir,
    statePath: relayStatePath,
    planPath,
    handoffPath,
    noWorktree: true,
    conversationId: 'conv-auto-1',
    env: {}
  })
  assert.equal(started.title, '中文标题无乱码验证')
  assert.equal(started.stages.length, 3)
  assert.equal(started.stages[0].status, 'in_progress')
  assert.equal(started.phase, 'implementing')

  // Attempting to skip straight to final gate is blocked while stages remain
  const skipRes = markFinalGatePassed({ repoRoot: dir, statePath: relayStatePath })
  assert.equal(skipRes.ok, false)
  assert.equal(skipRes.status, 'stages_incomplete')

  // Stop hook prevents premature pause to wait for user typing while stages remain (<120k)
  let fakeTokens = 85_000
  const stopOpts = {
    repoRoot: dir,
    statePath,
    relayStatePath,
    getTelemetry: (id) => ({
      conversationId: id,
      model: 'gemini-4-neon-high',
      contextTokens: fakeTokens
    })
  }
  const stopPush1 = evaluateStop(
    { conversationId: 'conv-auto-1', terminationReason: 'NO_TOOL_CALL' },
    stopOpts
  )
  assert.equal(stopPush1.decision, 'continue')
  assert.match(stopPush1.reason, /禁止提前停下来等用户打字回复/)

  // Stage 1 done at 95k (<120k) -> continue seamlessly in same window
  const s1 = completeCurrentStage({
    repoRoot: dir,
    statePath: relayStatePath,
    conversationId: 'conv-auto-1',
    getTelemetry: () => ({ contextTokens: 95_000 })
  })
  assert.equal(s1.ok, true)
  assert.equal(s1.nextAction, 'continue_in_window')
  assert.equal(s1.nextStage.id, 'stage-2')

  // Stage 2 done at 125k (>=120k) -> proactively handoff at clean stage boundary
  const s2 = completeCurrentStage({
    repoRoot: dir,
    statePath: relayStatePath,
    conversationId: 'conv-auto-1',
    getTelemetry: () => ({ contextTokens: 125_000 })
  })
  assert.equal(s2.ok, true)
  assert.equal(s2.nextAction, 'handoff')
  assert.equal(s2.nextStage.id, 'stage-3')

  // At 125k (>=120k), Stop hook directs straight to handoff instead of waiting for user
  fakeTokens = 125_000
  const stopPush2 = evaluateStop(
    { conversationId: 'conv-auto-1', terminationReason: 'NO_TOOL_CALL' },
    stopOpts
  )
  assert.equal(stopPush2.decision, 'continue')
  assert.match(stopPush2.reason, /120k 阶段交界线/)

  // Stage 3 done -> enters final_gate
  const s3 = completeCurrentStage({
    repoRoot: dir,
    statePath: relayStatePath,
    conversationId: 'conv-auto-2',
    getTelemetry: () => ({ contextTokens: 70_000 })
  })
  assert.equal(s3.ok, true)
  assert.equal(s3.phase, 'final_gate')

  // Mark final gate passed -> codex_review with no-blocking-bug pass rule
  const gp = markFinalGatePassed({
    repoRoot: dir,
    statePath: relayStatePath,
    conversationId: 'conv-auto-2',
    env: {}
  })
  assert.equal(gp.ok, true)
  assert.equal(gp.phase, 'codex_review')
  assert.match(gp.reviewPrompt, /无阻塞 bug 即放行/)

  // Round 1 block -> needs_fix, Round 2 prompt strictly incremental
  const r1 = recordCodexReviewResult({
    repoRoot: dir,
    statePath: relayStatePath,
    verdict: 'block',
    issues: 'P0: 空指针崩溃; P1: 漏校验权限'
  })
  assert.equal(r1.ok, true)
  assert.equal(r1.status, 'needs_fix')
  assert.equal(r1.roundsUsed, 1)
  const p2 = buildCodexReviewPrompt(readRelayState(relayStatePath, dir))
  assert.match(p2, /纯增量复审第 2\/2 轮/)
  assert.match(p2, /严禁扩面新抓无关边角料/)
  assert.match(p2, /空指针崩溃/)

  // PreToolUse hard-blocks a 3rd Codex diff review once roundsUsed hits maxRounds (2)
  const stateBeforeLimit = readRelayState(relayStatePath, dir)
  stateBeforeLimit.codexReview.roundsUsed = 2
  writeRelayState(stateBeforeLimit, relayStatePath)
  const denied3rd = evaluatePreToolUse(
    {
      conversationId: 'conv-auto-2',
      toolCall: {
        name: 'run_command',
        args: {
          CommandLine:
            'codex exec -s workspace-write --ephemeral -m gpt-6.3-astra "review git diff"'
        }
      }
    },
    { repoRoot: dir, relayStatePath, getTelemetry: () => ({ contextTokens: 60_000 }) }
  )
  assert.equal(denied3rd.decision, 'deny')
  assert.match(denied3rd.reason, /防无限返工硬拦截/)

  // Restore roundsUsed to 1 and test Round 2 block triggers hard circuit breaker
  stateBeforeLimit.codexReview.roundsUsed = 1
  writeRelayState(stateBeforeLimit, relayStatePath)
  const r2 = recordCodexReviewResult({
    repoRoot: dir,
    statePath: relayStatePath,
    verdict: 'block',
    issues: '仍存在权限绕过'
  })
  assert.equal(r2.ok, false)
  assert.equal(r2.status, 'review_circuit_breaker')
  assert.equal(readRelayState(relayStatePath, dir).enabled, false)
  assert.equal(readRelayState(relayStatePath, dir).phase, 'escalated')
})
