import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import {
  CLAUDE_PLUGIN_DIR_FLAG,
  claudeBinaryKey,
  createClaudeCliFlagSupport
} from './claude-cli-flag-support'

it('expires managed-settings flag refusals after the TTL while keeping unknown-option refusals', async () => {
  let now = 1_000
  const support = createClaudeCliFlagSupport({
    probe: async () => '2.1.94',
    keyOf: async () => '/usr/bin/claude\n1\n/repo',
    budgetMs: 500,
    now: () => now,
    managedRefusalTtlMs: 60_000
  })
  const launch = { command: 'claude', cwd: '/repo', env: { CLAUDE_CONFIG_DIR: '/acct-a' } }

  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('supported')

  support.observeExit(
    launch,
    new Error(
      "--plugin-dir is disabled by your organization's managed settings (disableSideloadFlags)"
    )
  )
  await Promise.resolve()

  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('unsupported')

  now += 60_000
  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('supported')

  support.observeExit(launch, new Error("unknown option '--plugin-dir'"))
  await Promise.resolve()

  now += 600_000
  expect(await support.check(CLAUDE_PLUGIN_DIR_FLAG, launch)).toBe('unsupported')
})

it('shares version cache across cwds for a real absolute binary', async () => {
  const root = await mkdtemp(join(tmpdir(), 'coco-claude-flag-'))
  try {
    const binDir = join(root, 'bin')
    const binPath = join(binDir, 'claude.cmd')
    const cwdA = join(root, 'work-a')
    const cwdB = join(root, 'work-b')
    await Promise.all([mkdir(binDir, { recursive: true }), mkdir(cwdA), mkdir(cwdB)])
    await writeFile(binPath, 'echo 2.1.94')

    const probe = vi.fn(async () => '2.1.94')
    const support = createClaudeCliFlagSupport({
      probe,
      keyOf: claudeBinaryKey,
      budgetMs: 500,
      now: () => 1_000
    })

    expect(
      await support.check(CLAUDE_PLUGIN_DIR_FLAG, { command: binPath, cwd: cwdA, env: {} })
    ).toBe('supported')
    expect(
      await support.check(CLAUDE_PLUGIN_DIR_FLAG, { command: binPath, cwd: cwdB, env: {} })
    ).toBe('supported')
    expect(probe).toHaveBeenCalledTimes(1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('isolates version cache by cwd for shim paths and relative commands', async () => {
  const root = await mkdtemp(join(tmpdir(), 'coco-claude-shim-'))
  try {
    const shimDir = join(root, 'shims')
    const shimPath = join(shimDir, 'claude.cmd')
    const cwdA = join(root, 'work-a')
    const cwdB = join(root, 'work-b')
    await Promise.all([mkdir(shimDir, { recursive: true }), mkdir(cwdA), mkdir(cwdB)])
    await writeFile(shimPath, 'echo 2.1.94')

    const shimProbe = vi.fn(async () => '2.1.94')
    const shimSupport = createClaudeCliFlagSupport({
      probe: shimProbe,
      keyOf: claudeBinaryKey,
      budgetMs: 500,
      now: () => 1_000
    })

    expect(
      await shimSupport.check(CLAUDE_PLUGIN_DIR_FLAG, { command: shimPath, cwd: cwdA, env: {} })
    ).toBe('supported')
    expect(
      await shimSupport.check(CLAUDE_PLUGIN_DIR_FLAG, { command: shimPath, cwd: cwdB, env: {} })
    ).toBe('supported')
    expect(shimProbe).toHaveBeenCalledTimes(2)

    const relativeProbe = vi.fn(async () => '2.1.94')
    const relativeSupport = createClaudeCliFlagSupport({
      probe: relativeProbe,
      keyOf: claudeBinaryKey,
      budgetMs: 500,
      now: () => 1_000
    })

    expect(
      await relativeSupport.check(CLAUDE_PLUGIN_DIR_FLAG, {
        command: 'package.json',
        cwd: cwdA,
        env: {}
      })
    ).toBe('supported')
    expect(
      await relativeSupport.check(CLAUDE_PLUGIN_DIR_FLAG, {
        command: 'package.json',
        cwd: cwdB,
        env: {}
      })
    ).toBe('supported')
    expect(relativeProbe).toHaveBeenCalledTimes(2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
