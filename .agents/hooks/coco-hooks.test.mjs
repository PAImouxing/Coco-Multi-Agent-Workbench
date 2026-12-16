import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { evaluatePreToolUse, evaluateStop, handlePostToolUse } from './coco-hooks.mjs'

test('PreToolUse blocks official Orca paths, processes, and git --no-verify', () => {
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'Remove-Item "C:\\Users\\amd\\AppData\\Local\\Programs\\orca\\app"' }
      }
    }).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'Remove-Item "%APPDATA%\\Orca" -Recurse -Force' }
      }
    }).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'Stop-Process -Name orca -Force' }
      }
    }).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'git commit -m "test" --no-verify' }
      }
    }).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'write_file',
        args: { Path: 'C:\\Users\\amd\\AppData\\Roaming\\Orca\\settings.json' }
      }
    }).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'git status; git commit --no-verify -m "bypass"' }
      }
    }).decision,
    'deny'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'git commit "--no-verify" -m "quoted"' }
      }
    }).decision,
    'deny'
  )
})

test('PreToolUse allows legitimate Coco repo searches, edits, and AGENTS.md', () => {
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'rg "orca" src/renderer' }
      }
    }).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'Start-Process orca-helper.exe' }
      }
    }).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'Write-Output electron --dev' }
      }
    }).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'edit_file',
        args: { Path: 'D:\\软件\\coco\\AGENTS.md' }
      }
    }).decision,
    'allow'
  )
  assert.equal(
    evaluatePreToolUse({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'corepack pnpm check:coco' }
      }
    }).decision,
    'allow'
  )
})

test('PostToolUse formats only edited repo .ts/.tsx and Stop enforces large-change vs small-change gates', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coco-hooks-test-'))
  try {
    const srcDir = path.join(tmpDir, 'src')
    fs.mkdirSync(srcDir, { recursive: true })
    const tsFile = path.join(srcDir, 'sample.ts')
    const tsFile2 = path.join(srcDir, 'label.ts')
    const tsFile3 = path.join(srcDir, 'spacing.ts')
    const highRiskFile = path.join(srcDir, 'auth-token.ts')
    const mdFile = path.join(tmpDir, 'README.md')
    fs.writeFileSync(tsFile, 'export const a = 1\n', 'utf8')
    fs.writeFileSync(tsFile2, 'export const b = 2\n', 'utf8')
    fs.writeFileSync(tsFile3, 'export const c = 3\n', 'utf8')
    fs.writeFileSync(highRiskFile, 'export const secret = 1\n', 'utf8')
    fs.writeFileSync(mdFile, '# readme\n', 'utf8')

    const statePath = path.join(tmpDir, '.state.json')
    const relayStatePath = path.join(tmpDir, '.relay-state.json')
    const ledgerPath = path.join(tmpDir, '.codex-ledger.jsonl')
    const formatted = []
    let currentFp = 'fp-v1'
    const opts = {
      repoRoot: tmpDir,
      statePath,
      relayStatePath,
      ledgerPath,
      getFingerprint: () => currentFp,
      formatFile: (abs) => {
        formatted.push(abs)
        return true
      }
    }

    // Pure Q&A without code edits allows Stop immediately
    assert.deepEqual(
      evaluateStop({ conversationId: 'conv-qa', terminationReason: 'NO_TOOL_CALL' }, opts),
      {}
    )

    // Editing README.md does not format or mark src code dirty
    handlePostToolUse(
      { conversationId: 'conv-small', toolCall: { name: 'edit_file', args: { Path: mdFile } } },
      opts
    )
    assert.deepEqual(formatted, [])
    assert.deepEqual(
      evaluateStop({ conversationId: 'conv-small', terminationReason: 'NO_TOOL_CALL' }, opts),
      {}
    )

    // Small change (1-2 non-high-risk files): requires basic check, does NOT force Codex review
    handlePostToolUse(
      { conversationId: 'conv-small', toolCall: { name: 'edit_file', args: { Path: tsFile } } },
      opts
    )
    assert.deepEqual(formatted, [tsFile])
    const smallBlocked = evaluateStop(
      { conversationId: 'conv-small', terminationReason: 'NO_TOOL_CALL' },
      opts
    )
    assert.equal(smallBlocked.decision, 'continue')
    assert.match(smallBlocked.reason, /小改/)
    assert.doesNotMatch(smallBlocked.reason, /Codex/)

    handlePostToolUse(
      {
        conversationId: 'conv-small',
        toolCall: { name: 'run_command', args: { CommandLine: 'corepack pnpm gate:coco' } }
      },
      opts
    )
    assert.deepEqual(
      evaluateStop({ conversationId: 'conv-small', terminationReason: 'NO_TOOL_CALL' }, opts),
      {}
    )

    // High-risk single file escalates to large change (requires check:coco + Codex medium review)
    handlePostToolUse(
      {
        conversationId: 'conv-risk',
        toolCall: { name: 'edit_file', args: { Path: highRiskFile } }
      },
      opts
    )
    const riskBlocked = evaluateStop(
      { conversationId: 'conv-risk', terminationReason: 'NO_TOOL_CALL' },
      opts
    )
    assert.equal(riskBlocked.decision, 'continue')
    assert.match(riskBlocked.reason, /大改/)
    assert.match(riskBlocked.reason, /check:coco/)
    assert.match(riskBlocked.reason, /medium/)

    // 3+ regular files escalate to large change and enforce matching fingerprints on both gates
    for (const f of [tsFile, tsFile2, tsFile3]) {
      handlePostToolUse(
        { conversationId: 'conv-1', toolCall: { name: 'edit_file', args: { Path: f } } },
        opts
      )
    }
    const blocked = evaluateStop(
      { conversationId: 'conv-1', terminationReason: 'NO_TOOL_CALL' },
      opts
    )
    assert.equal(blocked.decision, 'continue')
    assert.match(blocked.reason, /check:coco/)
    assert.match(blocked.reason, /Codex/)

    // Passing check:coco alone still requires Codex review
    handlePostToolUse(
      {
        conversationId: 'conv-1',
        toolCall: { name: 'run_command', args: { CommandLine: 'corepack pnpm check:coco' } }
      },
      opts
    )
    const stillBlocked = evaluateStop(
      { conversationId: 'conv-1', terminationReason: 'NO_TOOL_CALL' },
      opts
    )
    assert.equal(stillBlocked.decision, 'continue')
    assert.match(stillBlocked.reason, /Codex/)

    // Negative test: help/summarize/explain-only/non-diff review must NOT satisfy review gate
    for (const nonReviewCmd of [
      'codex exec --help',
      'codex exec -s workspace-write --ephemeral -m gpt-6.3-astra "summarize README"',
      'codex exec -s workspace-write --ephemeral -m gpt-6.3-astra "Explain git diff --stat"',
      'codex exec -s workspace-write --ephemeral -m gpt-6.3-astra "review README"'
    ]) {
      handlePostToolUse(
        {
          conversationId: 'conv-1',
          toolCall: {
            name: 'run_command',
            args: { CommandLine: nonReviewCmd }
          }
        },
        opts
      )
      assert.equal(
        evaluateStop({ conversationId: 'conv-1', terminationReason: 'NO_TOOL_CALL' }, opts)
          .decision,
        'continue'
      )
    }

    // Passing Codex diff review (without mandatory read-only flag) on same fingerprint allows Stop
    handlePostToolUse(
      {
        conversationId: 'conv-1',
        toolCall: {
          name: 'run_command',
          args: {
            CommandLine:
              'codex exec -s workspace-write --ephemeral -m gpt-6.3-astra "review git diff"'
          }
        }
      },
      opts
    )
    assert.deepEqual(
      evaluateStop({ conversationId: 'conv-1', terminationReason: 'NO_TOOL_CALL' }, opts),
      {}
    )

    // Further edit invalidates old fingerprint and requires fresh verification
    handlePostToolUse(
      { conversationId: 'conv-1', toolCall: { name: 'edit_file', args: { Path: tsFile } } },
      opts
    )
    currentFp = 'fp-v2'
    assert.equal(
      evaluateStop({ conversationId: 'conv-1', terminationReason: 'NO_TOOL_CALL' }, opts).decision,
      'continue'
    )

    // continuationActive=true prevents infinite Stop loops
    assert.deepEqual(
      evaluateStop(
        { conversationId: 'conv-1', terminationReason: 'NO_TOOL_CALL', continuationActive: true },
        opts
      ),
      {}
    )
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
