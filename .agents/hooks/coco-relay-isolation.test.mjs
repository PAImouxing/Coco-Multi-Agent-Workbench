import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { evaluatePreToolUse, evaluateStop } from './coco-hooks.mjs'
import { extractCodexTokensUsed } from './codex-ledger.mjs'
import {
  completeCurrentStage,
  executeHandoff,
  markFinalGatePassed,
  mergeIsolationToMain,
  prepareIsolationWorktree,
  readRelayState,
  recordCodexReviewResult,
  startRelaySession
} from './coco-relay.mjs'

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'coco-relay-isolation-test-'))
}

function initTempGitRepo() {
  const root = makeTempDir()
  const repo = path.join(root, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  execFileSync('git', ['init', '-b', 'main'], { cwd: repo, stdio: 'ignore' })
  execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: repo, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@local'], { cwd: repo, stdio: 'ignore' })
  fs.writeFileSync(path.join(repo, 'app.txt'), 'line1\n', 'utf8')
  fs.mkdirSync(path.join(repo, 'node_modules'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'node_modules', 'marker.txt'), 'ok', 'utf8')
  fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n.relay-state.json\n', 'utf8')
  execFileSync('git', ['add', '-A'], { cwd: repo, stdio: 'ignore' })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: 'ignore' })
  return { root, repo }
}

test('Worktree isolation: reuses node_modules, zero-conflict squash merge without auto-commit, conflict rollback, and dirty-main fallback', () => {
  const { root, repo } = initTempGitRepo()
  try {
    const planPath = path.join(repo, 'PLAN.md')
    fs.writeFileSync(planPath, '# Worktree Test\n- [ ] 修改 app.txt\n', 'utf8')
    execFileSync('git', ['add', 'PLAN.md'], { cwd: repo, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'add plan'], { cwd: repo, stdio: 'ignore' })

    const baseHead = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repo,
      encoding: 'utf8'
    }).trim()
    const relayStatePath = path.join(root, 'relay-state.json')
    const worktreePath = path.join(root, 'repo-relay-worktree')

    // 1. Clean main -> prepares persistent worktree + links node_modules
    const st = startRelaySession({
      repoRoot: repo,
      statePath: relayStatePath,
      planPath,
      worktreePath
    })
    assert.equal(st.isolation.mode, 'worktree')
    assert.equal(fs.existsSync(worktreePath), true)
    assert.equal(fs.existsSync(path.join(worktreePath, 'node_modules', 'marker.txt')), true)

    // Edit in worktree ONLY; main stays completely clean
    fs.writeFileSync(path.join(worktreePath, 'app.txt'), 'line1\nline2-from-worktree\n', 'utf8')
    assert.equal(fs.readFileSync(path.join(repo, 'app.txt'), 'utf8'), 'line1\n')

    // Premature merge before review pass is denied
    const earlyMerge = mergeIsolationToMain({ repoRoot: repo, statePath: relayStatePath })
    assert.equal(earlyMerge.ok, false)
    assert.equal(earlyMerge.status, 'not_ready_to_merge')

    // Complete stage -> gate pass -> codex pass -> zero-conflict squash merge
    completeCurrentStage({ repoRoot: repo, statePath: relayStatePath })
    markFinalGatePassed({ repoRoot: repo, statePath: relayStatePath })
    recordCodexReviewResult({ repoRoot: repo, statePath: relayStatePath, verdict: 'pass' })

    const merged = mergeIsolationToMain({ repoRoot: repo, statePath: relayStatePath })
    assert.equal(merged.ok, true)
    assert.equal(merged.status, 'merged')
    assert.equal(readRelayState(relayStatePath, repo).enabled, false)
    assert.equal(readRelayState(relayStatePath, repo).phase, 'completed')
    // Main now has merged content in working tree/index, WITHOUT auto-committing to main HEAD
    assert.equal(
      fs.readFileSync(path.join(repo, 'app.txt'), 'utf8'),
      'line1\nline2-from-worktree\n'
    )
    const headAfterMerge = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repo,
      encoding: 'utf8'
    }).trim()
    assert.equal(headAfterMerge, baseHead)

    // 2. Dirty main fallback: since main now has staged/uncommitted changes, new start safely degrades to in_place
    const stDirty = startRelaySession({
      repoRoot: repo,
      statePath: relayStatePath,
      planPath,
      worktreePath
    })
    assert.equal(stDirty.isolation.mode, 'in_place')
    assert.match(stDirty.isolation.fallbackReason, /未提交改动/)

    // 3. Conflict test: commit main, start worktree, modify same line in both main and worktree -> auto-merge aborts cleanly
    execFileSync('git', ['commit', '-m', 'user commits merged work'], {
      cwd: repo,
      stdio: 'ignore'
    })
    const stConflict = startRelaySession({
      repoRoot: repo,
      statePath: relayStatePath,
      planPath,
      worktreePath
    })
    assert.equal(stConflict.isolation.mode, 'worktree')
    fs.writeFileSync(path.join(worktreePath, 'app.txt'), 'worktree-version\n', 'utf8')
    // Someone commits conflicting edit directly on main
    fs.writeFileSync(path.join(repo, 'app.txt'), 'main-conflicting-version\n', 'utf8')
    execFileSync('git', ['add', 'app.txt'], { cwd: repo, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'concurrent main edit'], { cwd: repo, stdio: 'ignore' })

    completeCurrentStage({ repoRoot: repo, statePath: relayStatePath })
    markFinalGatePassed({ repoRoot: repo, statePath: relayStatePath })
    recordCodexReviewResult({ repoRoot: repo, statePath: relayStatePath, verdict: 'pass' })

    const conflictMerge = mergeIsolationToMain({ repoRoot: repo, statePath: relayStatePath })
    assert.equal(conflictMerge.ok, false)
    assert.equal(conflictMerge.status, 'merge_conflict')
    // Main remains clean with its own version, worktree branch preserved
    assert.equal(fs.readFileSync(path.join(repo, 'app.txt'), 'utf8'), 'main-conflicting-version\n')
    assert.equal(
      execFileSync('git', ['status', '--porcelain=v1'], { cwd: repo, encoding: 'utf8' }).trim(),
      ''
    )

    // 4. Restarting relay while unmerged conflict work exists in worktree must preserve it instead of hard-resetting
    const stProtected = startRelaySession({
      repoRoot: repo,
      statePath: relayStatePath,
      planPath,
      worktreePath
    })
    assert.equal(stProtected.isolation.mode, 'in_place')
    assert.match(stProtected.isolation.fallbackReason, /未合回改动/)
    assert.equal(fs.readFileSync(path.join(worktreePath, 'app.txt'), 'utf8'), 'worktree-version\n')
  } finally {
    try {
      execFileSync(
        'git',
        ['worktree', 'remove', '--force', path.join(root, 'repo-relay-worktree')],
        {
          cwd: repo,
          stdio: 'ignore'
        }
      )
    } catch {
      // ignore cleanup error
    }
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('extractCodexTokensUsed parses plain text, nested stdout object, and JSON usage formats', () => {
  assert.equal(extractCodexTokensUsed({ result: 'tokens used\n9,876\n' }), 9876)
  assert.equal(extractCodexTokensUsed({ toolResult: { stdout: '{"total_tokens": 4321}' } }), 4321)
  assert.equal(
    extractCodexTokensUsed({ output: '{"input_tokens": 3000, "output_tokens": 500}' }),
    3500
  )
  assert.equal(extractCodexTokensUsed({ output: 'no token info' }), null)
})

test('startRelaySession locks initial model tier and prevents silent downgrade when telemetry is unavailable on handoff', async () => {
  const dir = makeTempDir()
  const relayStatePath = path.join(dir, 'relay-state.json')
  const planPath = path.join(dir, 'PLAN.md')
  const handoffPath = path.join(dir, 'HANDOFF.md')
  fs.writeFileSync(planPath, '# 模型锁档验证\n- [ ] 阶段一\n', 'utf8')
  fs.writeFileSync(handoffPath, '# Handoff\n', 'utf8')

  const started = startRelaySession({
    repoRoot: dir,
    statePath: relayStatePath,
    planPath,
    handoffPath,
    noWorktree: true,
    conversationId: 'conv-start-high',
    getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 20_000 })
  })
  assert.equal(started.lockedModel, 'gemini-4-neon-high')

  const sentBodies = []
  const fakeFetch = async (_url, init) => {
    sentBodies.push(JSON.parse(init.body))
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ conversation: { id: 'conv-next-high' } })
    }
  }

  // Telemetry returns null (simulating unflushed or missing log) -> must still preserve locked gemini-4-neon-high
  const res = await executeHandoff({
    statePath: relayStatePath,
    repoRoot: dir,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999', ANTIGRAVITY_CSRF_TOKEN: 'csrf-test' },
    conversationId: 'conv-start-high',
    fetchImpl: fakeFetch,
    getRepoFp: () => 'fp-changed',
    getTelemetry: () => null
  })
  assert.equal(res.ok, true)
  assert.equal(res.inheritedModel, 'gemini-4-neon-high')
  assert.equal(sentBodies[0].model, 'gemini-4-neon-high')
})

test('prepareIsolationWorktree protects unmerged branch when worktree dir was deleted and fails closed on diff error', () => {
  const { root, repo } = initTempGitRepo()
  try {
    const worktreePath = path.join(root, 'repo-relay-worktree')
    const branch = 'coco/relay'

    // Create branch with an unmerged commit, then remove worktree directory while leaving refs/heads/coco/relay intact
    const first = prepareIsolationWorktree({ repoRoot: repo, worktreePath, branch })
    assert.equal(first.mode, 'worktree')
    fs.writeFileSync(path.join(worktreePath, 'app.txt'), 'unmerged-branch-work\n', 'utf8')
    execFileSync('git', ['add', 'app.txt'], { cwd: worktreePath, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'unmerged work'], { cwd: worktreePath, stdio: 'ignore' })
    const branchHeadBefore = execFileSync('git', ['rev-parse', `refs/heads/${branch}`], {
      cwd: repo,
      encoding: 'utf8'
    }).trim()

    // Remove worktree directory (unlink node_modules junction first on Windows, leaving refs/heads/coco/relay intact)
    fs.rmSync(path.join(worktreePath, 'node_modules'), { recursive: true, force: true })
    execFileSync('git', ['worktree', 'remove', '--force', worktreePath], {
      cwd: repo,
      stdio: 'ignore'
    })
    assert.equal(fs.existsSync(worktreePath), false)

    // 1. Must NOT reset refs/heads/coco/relay via `worktree add -B`; degrades safely to in_place
    const protectedRes = prepareIsolationWorktree({ repoRoot: repo, worktreePath, branch })
    assert.equal(protectedRes.mode, 'in_place')
    assert.match(protectedRes.fallbackReason, /仍有未合回改动/)
    const branchHeadAfter = execFileSync('git', ['rev-parse', `refs/heads/${branch}`], {
      cwd: repo,
      encoding: 'utf8'
    }).trim()
    assert.equal(branchHeadAfter, branchHeadBefore)

    // 2. When git diff throws, must fail closed instead of treating diff as 0 and resetting
    const failClosedRes = prepareIsolationWorktree({
      repoRoot: repo,
      worktreePath,
      branch,
      runGit: (cwd, args) => {
        if (args[0] === 'diff') {
          throw new Error('simulated diff failure')
        }
        return execFileSync('git', args, { cwd, encoding: 'utf8' })
      }
    })
    assert.equal(failClosedRes.mode, 'in_place')
    assert.match(failClosedRes.fallbackReason, /fail-closed/)
    assert.equal(
      execFileSync('git', ['rev-parse', `refs/heads/${branch}`], {
        cwd: repo,
        encoding: 'utf8'
      }).trim(),
      branchHeadBefore
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('Ad-hoc handoff works without start/plan, inherits live model, reminds once on Stop >=200k, and trips circuit breaker on stagnant chain', async () => {
  const dir = makeTempDir()
  try {
    const relayStatePath = path.join(dir, 'relay-state.json')
    const statePath = path.join(dir, 'hooks-state.json')
    const handoffPath = path.join(dir, 'HANDOFF.md')
    fs.writeFileSync(handoffPath, '# Handoff v1\n', 'utf8')

    // 1. Even with relay disabled, >=250k PreToolUse & >=200k Stop guide to ad-hoc handoff (Stop reminds once only)
    const hookOpts = {
      repoRoot: dir,
      statePath,
      relayStatePath,
      getTelemetry: (id) => ({
        conversationId: id,
        model: 'gemini-4-neon-high',
        contextTokens: 255_000
      })
    }
    const denied = evaluatePreToolUse(
      {
        conversationId: 'adhoc-conv-1',
        toolCall: { name: 'read_file', args: { Path: path.join(dir, 'src/a.ts') } }
      },
      hookOpts
    )
    assert.equal(denied.decision, 'deny')
    assert.match(denied.reason, /coco-relay\.mjs handoff/)

    const stop1 = evaluateStop(
      { conversationId: 'adhoc-conv-1', terminationReason: 'NO_TOOL_CALL' },
      hookOpts
    )
    assert.equal(stop1.decision, 'continue')
    assert.match(stop1.reason, /coco-relay\.mjs handoff/)
    const stop2 = evaluateStop(
      { conversationId: 'adhoc-conv-1', terminationReason: 'NO_TOOL_CALL' },
      hookOpts
    )
    assert.deepEqual(stop2, {})

    // 2. Ad-hoc executeHandoff succeeds without start/plan, uses current telemetry model, keeps enabled=false
    const sentBodies = []
    const fakeFetch = async (_url, init) => {
      sentBodies.push(JSON.parse(init.body))
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ conversation: { id: `adhoc-next-${sentBodies.length}` } })
      }
    }
    const env = {
      ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:9999',
      ANTIGRAVITY_CSRF_TOKEN: 'csrf-test',
      ANTIGRAVITY_PROJECT_ID: 'proj-coco'
    }

    const res1 = await executeHandoff({
      statePath: relayStatePath,
      repoRoot: dir,
      handoffPath,
      env,
      conversationId: 'adhoc-conv-1',
      title: '发版收尾',
      summary: '剩余线上验真与推送',
      fetchImpl: fakeFetch,
      getRepoFp: () => 'fp-same',
      getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 255_000 })
    })
    assert.equal(res1.ok, true)
    assert.equal(res1.status, 'created')
    assert.equal(res1.mode, 'adhoc')
    assert.equal(res1.inheritedModel, 'gemini-4-neon-high')
    assert.equal(sentBodies[0].model, 'gemini-4-neon-high')
    assert.equal(sentBodies[0].title, '发版收尾 [接力 #2]')
    assert.match(sentBodies[0].prompt[0].text, /HANDOFF\.md/)
    assert.doesNotMatch(sentBodies[0].prompt[0].text, /stage-done/)
    assert.equal(readRelayState(relayStatePath, dir).enabled, false)

    // Same conversation cannot duplicate handoff
    const dup = await executeHandoff({
      statePath: relayStatePath,
      repoRoot: dir,
      handoffPath,
      env,
      conversationId: 'adhoc-conv-1',
      fetchImpl: fakeFetch,
      getRepoFp: () => 'fp-same',
      getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 260_000 })
    })
    assert.equal(dup.status, 'already_handed_off')
    assert.equal(sentBodies.length, 1)

    // Chained child window with unchanged repo & HANDOFF trips circuit breaker on 2nd stagnant hop
    const hop2 = await executeHandoff({
      statePath: relayStatePath,
      repoRoot: dir,
      handoffPath,
      env,
      conversationId: 'adhoc-next-1',
      fetchImpl: fakeFetch,
      getRepoFp: () => 'fp-same',
      getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 210_000 })
    })
    assert.equal(hop2.ok, true)
    assert.equal(hop2.nextRound, 3)

    const hop3 = await executeHandoff({
      statePath: relayStatePath,
      repoRoot: dir,
      handoffPath,
      env,
      conversationId: 'adhoc-next-2',
      fetchImpl: fakeFetch,
      getRepoFp: () => 'fp-same',
      getTelemetry: () => ({ model: 'gemini-4-neon-high', contextTokens: 210_000 })
    })
    assert.equal(hop3.ok, false)
    assert.equal(hop3.status, 'circuit_breaker')

    // Brand-new unrelated window starts a fresh ad-hoc chain cleanly
    const fresh = await executeHandoff({
      statePath: relayStatePath,
      repoRoot: dir,
      handoffPath,
      env,
      conversationId: 'unrelated-new-conv',
      fetchImpl: fakeFetch,
      getRepoFp: () => 'fp-same',
      getTelemetry: () => ({ model: 'gemini-4-neon-medium', contextTokens: 205_000 })
    })
    assert.equal(fresh.ok, true)
    assert.equal(fresh.nextRound, 2)
    assert.equal(fresh.inheritedModel, 'gemini-4-neon-medium')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
