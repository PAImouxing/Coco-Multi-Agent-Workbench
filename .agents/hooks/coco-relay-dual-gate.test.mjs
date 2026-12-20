import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { evaluatePreToolUse, evaluateStop, handlePostToolUse } from './coco-hooks.mjs'
import { pruneStateConversations, readState, writeState } from './coco-hooks-helpers.mjs'
import {
  executeHandoff,
  inspectHandedOffSubagents,
  readRelayState,
  startRelaySession
} from './coco-relay.mjs'

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'coco-dual-gate-test-'))
}

test('200k wrap-up hard gate blocks new work while allowing edited-file wrap-up, tests, screenshots, and background control', () => {
  const dir = makeTempDir()
  const srcDir = path.join(dir, 'src')
  fs.mkdirSync(srcDir, { recursive: true })
  const editedFile = path.join(srcDir, 'edited.ts')
  const untouchedFile = path.join(srcDir, 'untouched.ts')
  const screenshot = path.join(dir, 'verify.png')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(editedFile, 'export const a = 1\n', 'utf8')
  fs.writeFileSync(untouchedFile, 'export const b = 2\n', 'utf8')
  fs.writeFileSync(screenshot, 'png-bytes', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  const statePath = path.join(dir, 'state.json')
  const relayStatePath = path.join(dir, 'relay-state.json')
  let tokens = 120_000
  const opts = {
    repoRoot: dir,
    statePath,
    relayStatePath,
    getTelemetry: (id) => ({ conversationId: id, contextTokens: tokens })
  }

  // Record editedFile as edited in current window before hitting 200k
  handlePostToolUse(
    { conversationId: 'c-wrap', toolCall: { name: 'edit_file', args: { Path: editedFile } } },
    opts
  )

  // Hit 200k wrap-up hard gate
  tokens = 205_000
  // ALLOWED: read/edit already-edited file, read screenshot, run vitest/check:coco, control desktop/subagent
  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-wrap', toolCall: { name: 'edit_file', args: { Path: editedFile } } },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-wrap', toolCall: { name: 'read_file', args: { Path: editedFile } } },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-wrap', toolCall: { name: 'read_file', args: { Path: screenshot } } },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: { name: 'run_command', args: { CommandLine: 'corepack pnpm gate:coco' } }
      },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: {
          name: 'call_mcp_tool',
          args: { ServerName: 'geminidock-win', ToolName: 'status', Arguments: { task_id: 't1' } }
        }
      },
      opts
    ).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: { name: 'manage_subagents', args: { Action: 'list' } }
      },
      opts
    ).decision,
    'allow'
  )

  // DENIED: untouched file read/edit, batch search, new subagent, new desktop dispatch, heavy build:win
  const denyUntouchedEdit = evaluatePreToolUse(
    { conversationId: 'c-wrap', toolCall: { name: 'edit_file', args: { Path: untouchedFile } } },
    opts
  )
  assert.equal(denyUntouchedEdit.decision, 'deny')
  assert.match(denyUntouchedEdit.reason, /200k 收尾硬闸拦截/)

  assert.equal(
    evaluatePreToolUse(
      { conversationId: 'c-wrap', toolCall: { name: 'read_file', args: { Path: untouchedFile } } },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: { name: 'invoke_subagent', args: { TypeName: 'research', Role: '查代码' } }
      },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: {
          name: 'call_mcp_tool',
          args: { ServerName: 'geminidock-win', ToolName: 'dispatch', Arguments: { dir } }
        }
      },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: { name: 'run_command', args: { CommandLine: 'corepack pnpm run build:win' } }
      },
      opts
    ).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse(
      {
        conversationId: 'c-wrap',
        toolCall: {
          name: 'mcp_agy-dart_fast_run_checks',
          args: { commands: [{ command: 'node scripts/unrelated.mjs' }] }
        }
      },
      opts
    ).decision,
    'deny'
  )
})

test('Read-only tools trigger 160k warning; non-owner side windows are isolated; retired windows stay silent and never deadlock on Stop', async () => {
  const dir = makeTempDir()
  const srcDir = path.join(dir, 'src')
  fs.mkdirSync(srcDir, { recursive: true })
  const codeFile = path.join(srcDir, 'auth-token.ts')
  fs.writeFileSync(codeFile, 'export const t = 1\n', 'utf8')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(planPath, '# Plan\n- [ ] Stage 1\n- [ ] Stage 2\n', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  const statePath = path.join(dir, 'state.json')
  const relayStatePath = path.join(dir, 'relay-state.json')
  startRelaySession({
    repoRoot: dir,
    statePath: relayStatePath,
    planPath,
    handoffPath,
    noWorktree: true,
    conversationId: 'owner-conv-1',
    getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 40_000 })
  })

  // 1. Read-only tool emits 160k warning
  const readWarn = handlePostToolUse(
    { conversationId: 'owner-conv-1', toolCall: { name: 'read_file', args: { Path: codeFile } } },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: () => ({ conversationId: 'owner-conv-1', contextTokens: 162_000 })
    }
  )
  assert.match(readWarn.systemMessage, /160k 预警/)

  // 2. Separate side-consultation window is NOT forced into managed workflow continuation
  const sideStop = evaluateStop(
    { conversationId: 'side-consult-conv', terminationReason: 'NO_TOOL_CALL' },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: () => ({ conversationId: 'side-consult-conv', contextTokens: 30_000 })
    }
  )
  assert.deepEqual(sideStop, {})

  // 3. Owner window hits 220k with dirtyCode -> Stop does NOT deadlock on gate/Codex, instead guides to handoff
  handlePostToolUse(
    { conversationId: 'owner-conv-1', toolCall: { name: 'edit_file', args: { Path: codeFile } } },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: () => ({ conversationId: 'owner-conv-1', contextTokens: 150_000 })
    }
  )
  const stopAt220 = evaluateStop(
    { conversationId: 'owner-conv-1', terminationReason: 'NO_TOOL_CALL' },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: () => ({ conversationId: 'owner-conv-1', contextTokens: 225_000 })
    }
  )
  assert.equal(stopAt220.decision, 'continue')
  assert.match(stopAt220.reason, /coco-relay\.mjs handoff/)

  // 4. After handoff, retired old window immediately exits cleanly on Stop and is blocked from mutating if re-woken
  const handoffRes = await executeHandoff({
    repoRoot: dir,
    statePath: relayStatePath,
    conversationId: 'owner-conv-1',
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    getRepoFp: () => 'fp-1',
    getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 225_000 }),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ conversation: { id: 'owner-conv-2' } })
    })
  })
  assert.equal(handoffRes.ok, true)
  assert.equal(readRelayState(relayStatePath, dir).ownerConversationId, 'owner-conv-2')

  const retiredStop = evaluateStop(
    { conversationId: 'owner-conv-1', terminationReason: 'NO_TOOL_CALL' },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: () => ({ conversationId: 'owner-conv-1', contextTokens: 225_000 })
    }
  )
  assert.deepEqual(retiredStop, {})

  const retiredWakeBlocked = evaluatePreToolUse(
    { conversationId: 'owner-conv-1', toolCall: { name: 'edit_file', args: { Path: codeFile } } },
    {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: () => ({ conversationId: 'owner-conv-1', contextTokens: 225_000 })
    }
  )
  assert.equal(retiredWakeBlocked.decision, 'deny')
  assert.match(retiredWakeBlocked.reason, /已交接旧窗静默锁/)
})

test('Tracks desktop tasks and subagents across handoff, inspects subagent transcript results, and prunes stale state entries', async () => {
  const dir = makeTempDir()
  const appDataDir = path.join(dir, 'appdata')
  const statePath = path.join(dir, 'state.json')
  const relayStatePath = path.join(dir, 'relay-state.json')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(planPath, '# Plan\n- [ ] S1\n', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  startRelaySession({
    repoRoot: dir,
    statePath: relayStatePath,
    planPath,
    handoffPath,
    noWorktree: true,
    conversationId: 'conv-bg-1'
  })

  // Track desktop dispatch and subagent spawn via PostToolUse
  const subId = '11111111-2222-3333-4444-555555555555'
  handlePostToolUse(
    {
      conversationId: 'conv-bg-1',
      result: JSON.stringify({ task_id: 'desk-task-99', status: 'running' }),
      toolCall: {
        name: 'call_mcp_tool',
        args: {
          ServerName: 'geminidock-win',
          ToolName: 'dispatch',
          Arguments: { dir, brief_text: '实现阶段 2 代码' }
        }
      }
    },
    { repoRoot: dir, statePath, relayStatePath, getTelemetry: () => ({ contextTokens: 80_000 }) }
  )
  handlePostToolUse(
    {
      conversationId: 'conv-bg-1',
      result: `Created the following subagent:\n{"conversationId":"${subId}"}`,
      toolCall: {
        name: 'invoke_subagent',
        args: { TypeName: 'research', Role: '只读调研员' }
      }
    },
    { repoRoot: dir, statePath, relayStatePath, getTelemetry: () => ({ contextTokens: 85_000 }) }
  )

  let capturedPrompt = ''
  const handoffRes = await executeHandoff({
    repoRoot: dir,
    statePath: relayStatePath,
    appDataDir,
    conversationId: 'conv-bg-1',
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    getRepoFp: () => 'fp-bg',
    getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 205_000 }),
    fetchImpl: async (_url, init) => {
      const parsed = JSON.parse(init.body)
      capturedPrompt = parsed.prompt[0].text
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ conversation: { id: 'conv-bg-2' } })
      }
    }
  })
  assert.equal(handoffRes.ok, true)
  assert.match(capturedPrompt, /desk-task-99/)
  assert.match(capturedPrompt, new RegExp(subId))
  assert.match(capturedPrompt, /coco-relay\.mjs subagents/)

  // Write mock subagent transcript and verify inspectHandedOffSubagents extracts result + runState
  const subLogDir = path.join(appDataDir, 'brain', subId, '.system_generated', 'logs')
  fs.mkdirSync(subLogDir, { recursive: true })
  fs.writeFileSync(
    path.join(subLogDir, 'transcript.jsonl'),
    [
      JSON.stringify({
        step_index: 5,
        type: 'PLANNER_RESPONSE',
        tool_calls: [{ name: 'send_message', args: { Message: '调研结论：根因在缓存未刷新。' } }],
        content: '已完成调研'
      })
    ].join('\n'),
    'utf8'
  )

  const inspected = await inspectHandedOffSubagents({
    repoRoot: dir,
    statePath: relayStatePath,
    appDataDir,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999', ANTIGRAVITY_CSRF_TOKEN: 'tok' },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ state: { runState: 'RUN_STATE_IDLE', summary: '调研完成' } })
    })
  })
  assert.equal(inspected.count, 1)
  assert.equal(inspected.subagents[0].runState, 'RUN_STATE_IDLE')
  assert.match(inspected.subagents[0].result, /根因在缓存未刷新/)

  // Terminal desktop status removes task from activeDesktopTasks
  handlePostToolUse(
    {
      conversationId: 'conv-bg-2',
      result: JSON.stringify({ task_id: 'desk-task-99', status: 'completed' }),
      toolCall: {
        name: 'call_mcp_tool',
        args: {
          ServerName: 'geminidock-win',
          ToolName: 'status',
          Arguments: { task_id: 'desk-task-99' }
        }
      }
    },
    { repoRoot: dir, statePath, relayStatePath, getTelemetry: () => ({ contextTokens: 50_000 }) }
  )
  assert.equal(readRelayState(relayStatePath, dir).activeDesktopTasks.length, 0)

  // State pruning keeps at most 20 recent conversations
  const bloated = { conversations: {} }
  for (let i = 0; i < 30; i++) {
    bloated.conversations[`c-${i}`] = { updatedAt: new Date(2026, 0, i + 1).toISOString() }
  }
  writeState(bloated, statePath)
  const pruned = readState(statePath)
  assert.equal(Object.keys(pruned.conversations).length, 20)
  assert.ok(pruned.conversations['c-29'])
  assert.equal(pruned.conversations['c-0'], undefined)
  assert.equal(Object.keys(pruneStateConversations(bloated, 5).conversations).length, 5)
})
