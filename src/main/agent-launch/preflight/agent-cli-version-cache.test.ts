import { chmod, mkdir, mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ProcessHostModule from '@orca/process-host'

const { runProcessMock } = vi.hoisted(() => ({
  runProcessMock: vi.fn()
}))

vi.mock('@orca/process-host', async (importOriginal) => {
  const actual = await importOriginal<typeof ProcessHostModule>()
  return {
    ...actual,
    runProcess: runProcessMock
  }
})

import {
  clearAgentCliVersionCache,
  getCachedAgentCliVersion,
  onCliBinaryFingerprintChanged,
  resolveCliBinaryFingerprint,
  setCachedAgentCliVersion,
  type CliBinaryFingerprintChangeEvent
} from './agent-cli-version-cache'
import { readAgentCliVersion } from './agent-cli-version-probe'
import { sharedStandbyPrewarmPool } from '../../provider-process/standby-prewarm'
// Import for side effect: registers onCliBinaryFingerprintChanged -> sharedStandbyPrewarmPool.clear.
import '../../runtime/agent-session/prewarm/structured-agent-standby-prewarm'

function okProcessResult(stdout: string) {
  return {
    stdout,
    stderr: '',
    code: 0,
    signal: null,
    timedOut: false,
    outputTruncated: false
  }
}

async function rewriteAndBumpMtime(filePath: string, nextContent: string): Promise<void> {
  const before = await stat(filePath)
  await writeFile(filePath, nextContent, 'utf8')
  const nextTime = new Date(Math.max(Date.now(), before.mtimeMs) + 2_000)
  await utimes(filePath, nextTime, nextTime)
}

describe('agent-cli-version-cache', () => {
  let root: string
  let unsubscribers: (() => void)[]

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'coco-cli-version-cache-'))
    unsubscribers = []
    clearAgentCliVersionCache()
    runProcessMock.mockReset()
  })

  afterEach(async () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe()
    }
    clearAgentCliVersionCache()
    vi.restoreAllMocks()
    await rm(root, { recursive: true, force: true })
  })

  it('caches version for a real executable and isolates distinct parseVersion functions', async () => {
    const cliPath = join(root, process.platform === 'win32' ? 'fake-cli.exe' : 'fake-cli')
    await writeFile(cliPath, '#!/bin/sh\necho 1.2.3\n', 'utf8')
    if (process.platform !== 'win32') {
      await chmod(cliPath, 0o755)
    }

    runProcessMock.mockResolvedValue(okProcessResult('tool 1.2.3\n'))

    expect(await readAgentCliVersion({ program: cliPath })).toEqual({ version: '1.2.3' })
    expect(await readAgentCliVersion({ program: cliPath })).toEqual({ version: '1.2.3' })
    expect(runProcessMock).toHaveBeenCalledTimes(1)

    function parseCustomCliVersion(output: string | null | undefined): string | null {
      return output?.includes('1.2.3') ? 'custom-1.2.3' : null
    }

    expect(await readAgentCliVersion({ program: cliPath }, parseCustomCliVersion)).toEqual({
      version: 'custom-1.2.3'
    })
    expect(runProcessMock).toHaveBeenCalledTimes(2)
  })

  it('invalidates cache and notifies listeners when a real target file changes', async () => {
    const cliPath = join(root, process.platform === 'win32' ? 'agent.exe' : 'agent')
    await writeFile(cliPath, 'binary-v1', 'utf8')
    if (process.platform !== 'win32') {
      await chmod(cliPath, 0o755)
    }

    runProcessMock
      .mockResolvedValueOnce(okProcessResult('1.0.0\n'))
      .mockResolvedValueOnce(okProcessResult('2.0.0\n'))

    const events: CliBinaryFingerprintChangeEvent[] = []
    unsubscribers.push(
      onCliBinaryFingerprintChanged(() => {
        throw new Error('listener failure must be isolated')
      })
    )
    unsubscribers.push(
      onCliBinaryFingerprintChanged((event) => {
        events.push(event)
      })
    )

    expect(await readAgentCliVersion({ program: cliPath })).toEqual({ version: '1.0.0' })
    expect(events).toHaveLength(0)

    await rewriteAndBumpMtime(cliPath, 'binary-v2-upgraded')

    expect(await readAgentCliVersion({ program: cliPath })).toEqual({ version: '2.0.0' })
    expect(runProcessMock).toHaveBeenCalledTimes(2)
    expect(events).toHaveLength(1)
    expect(events[0]?.previousFingerprint).not.toBe(events[0]?.nextFingerprint)
  })

  it('penetrates Windows .cmd shims and invalidates when only the target cli.js changes', async () => {
    const pkgDir = join(root, 'node_modules', 'demo-cli')
    await mkdir(pkgDir, { recursive: true })
    const targetJs = join(pkgDir, 'cli.js')
    await writeFile(targetJs, 'console.log("1.0.0")\n', 'utf8')

    const shimCmd = join(root, 'demo-cli.cmd')
    await writeFile(
      shimCmd,
      [
        '@ECHO off',
        'GOTO start',
        ':find_dp0',
        'SET dp0=%~dp0',
        'EXIT /b',
        ':start',
        'SETLOCAL',
        'CALL :find_dp0',
        'IF EXIST "%dp0%\\node.exe" (',
        '  SET "_prog=%dp0%\\node.exe"',
        ') ELSE (',
        '  SET "_prog=node"',
        ')',
        '"%_prog%" "%dp0%\\node_modules\\demo-cli\\cli.js" %*'
      ].join('\r\n'),
      'utf8'
    )

    const events: CliBinaryFingerprintChangeEvent[] = []
    unsubscribers.push(onCliBinaryFingerprintChanged((event) => events.push(event)))

    const first = await getCachedAgentCliVersion({
      program: 'demo-cli',
      env: { PATH: root },
      platform: 'win32'
    })
    expect(first.version).toBeNull()
    expect(first.fingerprint).not.toBeNull()
    setCachedAgentCliVersion(first.fingerprint!, 'default', '1.0.0')

    const hit = await getCachedAgentCliVersion({
      program: 'demo-cli',
      env: { PATH: root },
      platform: 'win32'
    })
    expect(hit.version).toBe('1.0.0')

    const shimStatBefore = await stat(shimCmd)
    await rewriteAndBumpMtime(targetJs, 'console.log("1.1.0-upgraded")\n')
    const shimStatAfter = await stat(shimCmd)
    expect(shimStatAfter.mtimeMs).toBe(shimStatBefore.mtimeMs)
    expect(shimStatAfter.size).toBe(shimStatBefore.size)

    const afterUpgrade = await getCachedAgentCliVersion({
      program: 'demo-cli',
      env: { PATH: root },
      platform: 'win32'
    })
    expect(afterUpgrade.version).toBeNull()
    expect(afterUpgrade.fingerprint).not.toBeNull()
    expect(afterUpgrade.fingerprint?.fingerprint).not.toBe(first.fingerprint?.fingerprint)
    expect(events).toHaveLength(1)
  })

  it('penetrates Windows .ps1 shims and invalidates when only the $PSScriptRoot target changes', async () => {
    const distDir = join(root, 'dist')
    await mkdir(distDir, { recursive: true })
    const targetJs = join(distDir, 'cli.mjs')
    await writeFile(targetJs, 'export const version = "3.0.0"\n', 'utf8')

    const shimPs1 = join(root, 'demo-cli.ps1')
    await writeFile(
      shimPs1,
      ['#!/usr/bin/env pwsh', '& node "$PSScriptRoot/dist/cli.mjs" @args'].join('\r\n'),
      'utf8'
    )

    const first = await resolveCliBinaryFingerprint({
      program: shimPs1,
      platform: 'win32'
    })
    expect(first).not.toBeNull()
    setCachedAgentCliVersion(first!, 'default', '3.0.0')

    await rewriteAndBumpMtime(targetJs, 'export const version = "3.1.0-next"\n')

    const afterUpgrade = await getCachedAgentCliVersion({
      program: shimPs1,
      platform: 'win32'
    })
    expect(afterUpgrade.version).toBeNull()
    expect(afterUpgrade.fingerprint?.fingerprint).not.toBe(first?.fingerprint)
  })

  it('returns null and refuses caching for dynamic or broken .cmd shims', async () => {
    const dynamicCmd = join(root, 'dynamic.cmd')
    await writeFile(dynamicCmd, '@echo off\r\necho dynamic\r\n', 'utf8')

    const brokenCmd = join(root, 'broken.cmd')
    await writeFile(brokenCmd, '@echo off\r\nnode "%~dp0missing-target.js" %*\r\n', 'utf8')

    expect(await resolveCliBinaryFingerprint({ program: dynamicCmd, platform: 'win32' })).toBeNull()
    expect(await resolveCliBinaryFingerprint({ program: brokenCmd, platform: 'win32' })).toBeNull()

    // P1 regression: dynamic target with existing sibling node.exe MUST fail closed instead of caching node.exe alone.
    const bundledNode = join(root, 'node.exe')
    await writeFile(bundledNode, 'fake-node-binary', 'utf8')
    const dynamicWithNodeCmd = join(root, 'dynamic-with-node.cmd')
    await writeFile(
      dynamicWithNodeCmd,
      '@echo off\r\n"%~dp0node.exe" "%APP_HOME%\\cli.js" %*\r\n',
      'utf8'
    )
    expect(
      await resolveCliBinaryFingerprint({ program: dynamicWithNodeCmd, platform: 'win32' })
    ).toBeNull()

    // P1 regression: bare interpreter invocation with unresolved/eval operand MUST NOT be cached.
    expect(
      await resolveCliBinaryFingerprint({
        program: bundledNode,
        prefixArgs: ['-e', 'console.log("1.0.0")'],
        platform: 'win32'
      })
    ).toBeNull()

    runProcessMock.mockResolvedValue(okProcessResult('9.9.9\n'))
    expect(await readAgentCliVersion({ program: dynamicCmd })).toEqual({ version: '9.9.9' })
    expect(await readAgentCliVersion({ program: dynamicCmd })).toEqual({ version: '9.9.9' })
    expect(runProcessMock).toHaveBeenCalledTimes(2)
  })

  it('clears sharedStandbyPrewarmPool when a cached CLI fingerprint changes', async () => {
    const cliPath = join(root, process.platform === 'win32' ? 'codex.exe' : 'codex')
    await writeFile(cliPath, 'codex-v1', 'utf8')
    if (process.platform !== 'win32') {
      await chmod(cliPath, 0o755)
    }

    const clearSpy = vi.spyOn(sharedStandbyPrewarmPool, 'clear').mockResolvedValue(undefined)

    const initial = await resolveCliBinaryFingerprint({ program: cliPath })
    expect(initial).not.toBeNull()
    setCachedAgentCliVersion(initial!, 'default', '0.100.0')
    expect(clearSpy).not.toHaveBeenCalled()

    await rewriteAndBumpMtime(cliPath, 'codex-v2-upgraded')

    const next = await getCachedAgentCliVersion({ program: cliPath })
    expect(next.version).toBeNull()
    expect(next.fingerprint?.fingerprint).not.toBe(initial?.fingerprint)
    expect(clearSpy).toHaveBeenCalledWith('cli-binary-changed')
  })

  it('reuses short-TTL resolved target cache while failing closed immediately if a target disappears', async () => {
    const cliPath = join(root, process.platform === 'win32' ? 'fast-cli.exe' : 'fast-cli')
    await writeFile(cliPath, 'fast-v1', 'utf8')
    if (process.platform !== 'win32') {
      await chmod(cliPath, 0o755)
    }

    const first = await resolveCliBinaryFingerprint({
      program: process.platform === 'win32' ? 'fast-cli' : 'fast-cli',
      env: { PATH: root }
    })
    const second = await resolveCliBinaryFingerprint({
      program: process.platform === 'win32' ? 'fast-cli' : 'fast-cli',
      env: { PATH: root }
    })
    expect(first).not.toBeNull()
    expect(second).toEqual(first)

    // Deleting the target binary must immediately invalidate the cached target resolution (fail closed).
    await rm(cliPath)
    const afterDelete = await resolveCliBinaryFingerprint({
      program: process.platform === 'win32' ? 'fast-cli' : 'fast-cli',
      env: { PATH: root }
    })
    expect(afterDelete).toBeNull()
  })

  it('invalidates cached resolved target immediately when readAgentCliVersion fails, times out, or returns non-zero (#11)', async () => {
    const dirA = join(root, 'bin-a')
    const dirB = join(root, 'bin-b')
    await mkdir(dirA, { recursive: true })
    await mkdir(dirB, { recursive: true })
    const exeName = process.platform === 'win32' ? 'retry-cli.exe' : 'retry-cli'
    const cliA = join(dirA, exeName)
    const cliB = join(dirB, exeName)
    await writeFile(cliA, 'v1-broken', 'utf8')
    await writeFile(cliB, 'v2-healthy', 'utf8')
    if (process.platform !== 'win32') {
      await chmod(cliA, 0o755)
      await chmod(cliB, 0o755)
    }

    const env = { PATH: `${dirA}${process.platform === 'win32' ? ';' : ':'}${dirB}` }
    const cachedFirst = await resolveCliBinaryFingerprint({ program: 'retry-cli', env })
    expect(cachedFirst?.resolvedTargets[0]).toBe(cliA)

    // Probe fails (non-zero exit) -> must invalidate cached target so next probe re-resolves PATH
    runProcessMock.mockResolvedValueOnce({
      stdout: '',
      stderr: 'broken shim',
      code: 1,
      signal: null,
      timedOut: false,
      outputTruncated: false
    })
    expect(await readAgentCliVersion({ program: 'retry-cli', env })).toEqual({ version: null })

    await rm(cliA)
    runProcessMock.mockResolvedValueOnce(okProcessResult('2.5.0\n'))
    expect(await readAgentCliVersion({ program: 'retry-cli', env })).toEqual({ version: '2.5.0' })

    const resolvedAfterFallback = await resolveCliBinaryFingerprint({ program: 'retry-cli', env })
    expect(resolvedAfterFallback?.resolvedTargets[0]).toBe(cliB)

    // Timeout failure also invalidates resolved target without poisoning cache
    clearAgentCliVersionCache()
    runProcessMock.mockResolvedValueOnce({
      stdout: '',
      stderr: '',
      code: null,
      signal: 'SIGTERM',
      timedOut: true,
      outputTruncated: false
    })
    expect(await readAgentCliVersion({ program: 'retry-cli', env })).toEqual({ version: null })
    runProcessMock.mockResolvedValueOnce(okProcessResult('2.6.0\n'))
    expect(await readAgentCliVersion({ program: 'retry-cli', env })).toEqual({ version: '2.6.0' })
  })
})
