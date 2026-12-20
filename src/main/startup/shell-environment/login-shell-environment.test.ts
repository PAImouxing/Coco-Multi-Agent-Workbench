import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type * as hydrateShellPath from './hydrate-shell-path'
import { withLaunchPath } from './hydrate-shell-path'
import { captureLoginShellEnvironment } from './login-shell-environment'

vi.mock('./hydrate-shell-path', async (actual) => {
  const module = await actual<typeof hydrateShellPath>()
  return { ...module, withLaunchPath: vi.fn(module.withLaunchPath) }
})

const launchPath = process.env.PATH
let dir: string | null = null

afterEach(() => {
  process.env.PATH = launchPath
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = null
  }
})

it.skipIf(process.platform === 'win32')(
  'runs the profile on the launch PATH, so profile entries appear once',
  async () => {
    dir = mkdtempSync(join(tmpdir(), 'orca-login-shell-'))
    const rcBin = join(dir, 'rc-bin')
    const orcaSeeded = join(dir, 'orca-seeded-bin')
    const shell = join(dir, 'fake-shell')
    // Stands in for `zsh -ilc`: the "rc file" prepends rcBin, then the command runs.
    writeFileSync(shell, `#!/bin/sh\nexport PATH="${rcBin}:$PATH"\nexec /bin/sh -c "$2"\n`)
    chmodSync(shell, 0o755)
    // Startup hydration already merged the profile's entries and Orca's seeded dirs into process.env.
    process.env.PATH = [rcBin, launchPath, orcaSeeded].join(delimiter)

    const capture = await captureLoginShellEnvironment({ shellOverride: shell })

    expect(capture.status).toBe('captured')
    const segments = capture.env.PATH!.split(delimiter)
    expect(segments.filter((segment) => segment === rcBin)).toHaveLength(1)
    expect(segments[0]).toBe(rcBin)
    expect(segments).toContain(orcaSeeded)
  }
)

it.skipIf(process.platform === 'win32')('a cached read builds no probe env', async () => {
  vi.mocked(withLaunchPath).mockClear()
  const spawner = vi.fn(async () => ({ PATH: '/captured' }))
  const shellOverride = '/bin/cached-read-shell'
  expect((await captureLoginShellEnvironment({ shellOverride, spawner })).status).toBe('captured')
  expect(vi.mocked(withLaunchPath)).toHaveBeenCalledTimes(1)

  await captureLoginShellEnvironment({ shellOverride, spawner })
  await captureLoginShellEnvironment({ shellOverride, spawner, cachedOnly: true })
  expect(spawner).toHaveBeenCalledTimes(1)
  expect(vi.mocked(withLaunchPath)).toHaveBeenCalledTimes(1)
})

it('returns fallback immediately on cold cache when nonBlockingColdFallback is true while warming in background', async () => {
  let resolveSpawn!: (env: NodeJS.ProcessEnv | null) => void
  const spawner = vi.fn(
    () =>
      new Promise<NodeJS.ProcessEnv | null>((resolve) => {
        resolveSpawn = resolve
      })
  )
  const shellOverride = `fake-nonblocking-shell-${Date.now()}`
  const baseEnv: NodeJS.ProcessEnv = { PATH: 'C:\\Base', ONLY_BASE: '1' }

  // Cold read must not block on the pending PowerShell/profile probe.
  const cold = await captureLoginShellEnvironment({
    shellOverride,
    env: baseEnv,
    spawner,
    nonBlockingColdFallback: true
  })
  expect(cold.status).toBe('fallback')
  expect(cold.env.ONLY_BASE).toBe('1')
  expect(spawner).toHaveBeenCalledTimes(1)

  // Explicit startedAfter retry must still wait for the capture.
  const waitingRetry = captureLoginShellEnvironment({
    shellOverride,
    env: baseEnv,
    spawner,
    startedAfter: Date.now() - 1000,
    nonBlockingColdFallback: true
  })
  resolveSpawn({ PATH: 'C:\\Profile;C:\\Base', PROFILE_LOADED: 'yes' })
  const warmed = await waitingRetry
  expect(warmed.status).toBe('captured')
  expect(warmed.env.PROFILE_LOADED).toBe('yes')

  // Subsequent non-blocking reads immediately serve the warmed profile snapshot.
  const cached = await captureLoginShellEnvironment({
    shellOverride,
    env: baseEnv,
    spawner,
    nonBlockingColdFallback: true
  })
  expect(cached.status).toBe('captured')
  expect(cached.env.PROFILE_LOADED).toBe('yes')
  expect(spawner).toHaveBeenCalledTimes(1)
})
