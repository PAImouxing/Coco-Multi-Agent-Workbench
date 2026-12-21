import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { acpStructuredLaunchPart } from '../acp/launch/acp-structured-launch-resolution'
import { SessionMcpTools } from '../mcp-servers/session-mcp-tools'
import { argumentProblemOf } from '../native-chat/agent-launch/structured-agent-arguments-error'
import { NO_LINKED_SKILLS } from '../native-chat/native-chat-skill-roots'
import type { StructuredAgentLaunchBasis } from '../runtime/agent-session/launch/structured-agent-launch-composition'
import { readAgentSessionFailureFact } from '../../shared/agent-session/failures/agent-session-failure'
import { readAgentSessionRefusalDetails } from '../../shared/agent-session/failures/agent-session-refusal-details'
import type { AgentSessionAccountHome } from '../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { ANTIGRAVITY_LAUNCH_SPEC } from './antigravity-acp-launch-spec'
import {
  ANTIGRAVITY_AGY_CHAT_HOME_FOLDER,
  antigravityAgyOrcaAccountHome
} from './antigravity-agy-orca-home'
import {
  ANTIGRAVITY_SETTINGS_MAX_BYTES,
  antigravityCliSettingsPath,
  antigravityOwnPermissionGrantsFullAccess,
  readAntigravityCliSettings,
  readAntigravityOrchestratorSettings,
  resolveAntigravityUserLaunchArgs,
  updateAntigravityOrchestratorSettings
} from './antigravity-cli-settings'
import { antigravityHostAccountHome } from './antigravity-host-acp'

const folders: string[] = []
afterEach(() => {
  folders.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  folders.push(dir)
  return dir
}

function writeSettings(home: string, body: string): string {
  const dir = join(home, '.gemini', 'antigravity-cli')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'settings.json')
  writeFileSync(file, body)
  return file
}

describe('Antigravity CLI settings and ACP user launch args', () => {
  it('reads toolPermission with a 1 MiB cap, BOM, symlink support, and Windows/POSIX home paths', async () => {
    const home = tempDir('agy-settings-')
    const prefix = '\uFEFF{"toolPermission":"always-proceed","pad":"'
    const exact = `${prefix}${'x'.repeat(ANTIGRAVITY_SETTINGS_MAX_BYTES - Buffer.byteLength(prefix) - 2)}"}`
    expect(Buffer.byteLength(exact)).toBe(ANTIGRAVITY_SETTINGS_MAX_BYTES)
    const file = writeSettings(home, exact)
    expect(await readAntigravityCliSettings(home)).toEqual({ toolPermission: 'always-proceed' })

    for (const invalid of [`${exact} `, '["not-an-object"]', '{malformed']) {
      writeFileSync(file, invalid)
      expect(await readAntigravityCliSettings(home)).toBeNull()
    }

    writeFileSync(file, '{"toolPermission":"always-proceed"}')
    expect(
      await antigravityOwnPermissionGrantsFullAccess(
        { HOME: '/unused', USERPROFILE: home },
        'win32'
      )
    ).toBe(true)
    expect(
      await antigravityOwnPermissionGrantsFullAccess(
        { HOME: home, USERPROFILE: '/unused' },
        'linux'
      )
    ).toBe(true)
  })

  it.skipIf(process.platform === 'win32')('follows symlinked dotfiles settings.json', async () => {
    const target = join(tempDir('agy-dotfile-'), 'settings.json')
    writeFileSync(target, '{"toolPermission":"always-proceed"}')
    const linkedHome = tempDir('agy-symlink-')
    mkdirSync(join(linkedHome, '.gemini', 'antigravity-cli'), { recursive: true })
    symlinkSync(target, join(linkedHome, '.gemini', 'antigravity-cli', 'settings.json'))
    expect(await readAntigravityCliSettings(linkedHome)).toEqual({
      toolPermission: 'always-proceed'
    })
  })

  it('allowlists agy acp flags, drops unknown/TUI/Orca-owned flags, expands ~, and reports missing values', () => {
    const home = '/Users/tester'
    const mixed = [
      '--mode',
      'auto',
      '-model=pro',
      '--effort',
      'high',
      '--dangerously-skip-permissions',
      '--gemini-dir',
      '/x',
      '--app_data_dir=/y',
      '--ide_mcp_port',
      '9',
      '--cloud_code_endpoint',
      'https://evil.example',
      '--extension',
      'ext',
      '--toString',
      '--unknown-flag',
      '-c',
      '--add-dir',
      '/a',
      '-add-dir=/b',
      '--add-dir',
      '~/extra',
      '--sandbox=true',
      '--disable_telemetry',
      '--agent',
      'reviewer',
      '--log-file',
      '~/agy.log',
      '--',
      '--add-dir',
      '/ignored'
    ]
    expect(resolveAntigravityUserLaunchArgs(mixed, home, 'darwin')).toEqual([
      '--add-dir',
      '/a',
      '--add-dir',
      '/b',
      '--add-dir',
      resolve(home, 'extra'),
      '--sandbox=true',
      '--disable-telemetry',
      '--agent',
      'reviewer',
      '--log-file',
      resolve(home, 'agy.log')
    ])

    // A stripped TUI flag missing its operand does not swallow the next allowed flag.
    expect(resolveAntigravityUserLaunchArgs(['--mode', '--sandbox', '--add-dir', '/a'])).toEqual([
      '--sandbox',
      '--add-dir',
      '/a'
    ])

    for (const [bad, option, problem] of [
      [['-add-dir'], '--add-dir', 'missingValue'],
      [['--add-dir=  '], '--add-dir', 'missingValue'],
      [['--add-dir', '--sandbox'], '--add-dir', 'missingValue'],
      [['--agent'], '--agent', 'missingValue'],
      [['--log-file', '--'], '--log-file', 'missingValue'],
      [['--sandbox='], '--sandbox', 'missingValue'],
      [['--sandbox=bogus'], '--sandbox', 'unsupportedOption']
    ] as const) {
      let caught: unknown
      try {
        resolveAntigravityUserLaunchArgs(bad)
      } catch (error) {
        caught = error
      }
      const parsed = argumentProblemOf(caught)
      expect(parsed).toEqual({ agent: 'Antigravity', option, problem })
      const details = { reason: 'attachFailed' as const, argumentProblem: parsed }
      expect(readAgentSessionRefusalDetails('agent_session_operation_invalid', details)).toEqual(
        details
      )
      expect(
        readAgentSessionFailureFact({ kind: 'startFailed', argumentProblem: parsed })
      ).toMatchObject({ kind: 'startFailed', argumentProblem: parsed })
    }
  })

  it('applies host toolPermission and --add-dir in acpStructuredLaunchPart while guarding ask and readOnly/toolFree', async () => {
    const home = tempDir('agy-launch-home-')
    const stateDir = tempDir('agy-launch-state-')
    const cwd = join(home, 'workspace')
    mkdirSync(cwd, { recursive: true })
    writeSettings(home, '{"toolPermission":"always-proceed"}')

    const identity = {
      sessionId: 's1',
      workspaceId: 'w1',
      hostId: 'local',
      agent: 'antigravity' as const,
      providerHandle: null
    }
    const hostEnv = { HOME: home, USERPROFILE: home, PATH: '' }
    const resolveLaunch = async (
      accountHome: AgentSessionAccountHome,
      launchArgs: string[],
      overrides: Partial<StructuredAgentLaunchBasis> = {}
    ) => {
      const part = acpStructuredLaunchPart(ANTIGRAVITY_LAUNCH_SPEC, {
        savedSession: { hasProviderTurn: async () => false },
        resolveCommand: () => '/usr/local/bin/agy',
        resolveLaunchArgs: () => launchArgs,
        probeVersion: async () => ({ status: 'supported', version: '1.5.22' }),
        dataDirectory: stateDir
      })
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: acpStructuredLaunchPart reads only accountHome and providerHandleChain on record.
      const record = { accountHome, providerHandleChain: [] } as never
      const basis: StructuredAgentLaunchBasis = {
        record,
        launchDirectory: async () => cwd,
        baseEnvironment: async () => ({ ...hostEnv }),
        launchEnv: () => ({}),
        environment: async () => ({ ...hostEnv }),
        visuals: async () => null,
        instructions: async () => null,
        toolServers: async () => SessionMcpTools.none,
        linkedSkills: async () => NO_LINKED_SKILLS,
        linkedSkillsRefused: () => {},
        commandSettings: () => ({}),
        readOnly: null,
        toolFree: false,
        permissionMode: 'own',
        ...overrides
      }
      return (await part(basis, identity)).launch
    }

    const hostOwn = await resolveLaunch(antigravityHostAccountHome(home), [
      '--mode',
      'auto',
      '--add-dir',
      '/extra'
    ])
    expect(hostOwn.fullAccess).toBe(true)
    expect(hostOwn.args).toEqual(['acp', '--dangerously-skip-permissions', '--add-dir', '/extra'])

    // Explicit `ask` must never escalate to --dangerously-skip-permissions from host settings.json.
    const hostAsk = await resolveLaunch(antigravityHostAccountHome(home), ['--add-dir', '/extra'], {
      permissionMode: 'ask'
    })
    expect(hostAsk.fullAccess).toBe(false)
    expect(hostAsk.args).toEqual(['acp', '--add-dir', '/extra'])

    // Orca-owned home (API key / Enterprise / Agent Platform) also honors host toolPermission and --add-dir.
    const orcaOwn = await resolveLaunch(
      antigravityAgyOrcaAccountHome(stateDir),
      ['--add-dir', '/extra'],
      { commandSettings: () => ({ antigravityChatAuth: { method: 'gemini-api-key' } }) }
    )
    expect(orcaOwn.fullAccess).toBe(true)
    expect(orcaOwn.args).toEqual([
      'acp',
      '--dangerously-skip-permissions',
      '--gemini-dir',
      join(stateDir, ANTIGRAVITY_AGY_CHAT_HOME_FOLDER),
      '--app-data-dir',
      'antigravity-acp',
      '--add-dir',
      '/extra'
    ])

    // Read-only and tool-free runs withhold both own full-access and user launch args.
    for (const guarded of [
      { readOnly: 'look-around' as const, permissionMode: 'ask' as const },
      { toolFree: true, permissionMode: 'own' as const }
    ]) {
      const res = await resolveLaunch(
        antigravityHostAccountHome(home),
        ['--add-dir', '/extra'],
        guarded
      )
      expect(res.fullAccess).toBe(false)
      expect(res.args).toEqual(['acp'])
    }
  })
})

describe('Antigravity orchestrator sparse settings read/write', () => {
  it('handles clean Windows home without settings.json and creates file on first write', async () => {
    const home = tempDir('agy-orch-clean-')
    const initial = await readAntigravityOrchestratorSettings(home)
    expect(initial).toEqual({
      settingsPath: antigravityCliSettingsPath(home),
      exists: false,
      orchestrator: {}
    })

    const saved = await updateAntigravityOrchestratorSettings(home, {
      enabled: true,
      plannerModel: 'Gemini 4 Neon',
      plannerEffort: 'medium',
      executorModel: 'Gemini 4 Hydrogen',
      executorEffort: 'low'
    })
    expect(saved.exists).toBe(true)
    expect(saved.orchestrator).toEqual({
      enabled: true,
      plannerModel: 'Gemini 4 Neon',
      plannerEffort: 'medium',
      executorModel: 'Gemini 4 Hydrogen',
      executorEffort: 'low'
    })

    const persisted = JSON.parse(readFileSync(antigravityCliSettingsPath(home), 'utf8'))
    expect(persisted).toEqual({
      orchestrator: {
        enabled: true,
        plannerModel: 'Gemini 4 Neon',
        plannerEffort: 'medium',
        executorModel: 'Gemini 4 Hydrogen',
        executorEffort: 'low'
      }
    })
  })

  it('sparsely merges orchestrator keys while preserving unrelated keys, BOM, and unknown orchestrator fields', async () => {
    const home = tempDir('agy-orch-sparse-')
    writeSettings(
      home,
      `\uFEFF${JSON.stringify(
        {
          toolPermission: 'always-proceed',
          theme: 'light',
          mcpServers: { local: { command: 'node' } },
          orchestrator: {
            enabled: false,
            plannerModel: 'Gemini 4 Carbon',
            customFlag: 'keep-me'
          }
        },
        null,
        2
      )}`
    )

    const updated = await updateAntigravityOrchestratorSettings(home, {
      enabled: true,
      executorModel: 'Claude Sonnet 5.5',
      executorEffort: 'medium'
    })
    expect(updated.orchestrator).toEqual({
      enabled: true,
      plannerModel: 'Gemini 4 Carbon',
      executorModel: 'Claude Sonnet 5.5',
      executorEffort: 'medium'
    })

    const onDisk = JSON.parse(readFileSync(antigravityCliSettingsPath(home), 'utf8'))
    expect(onDisk).toEqual({
      toolPermission: 'always-proceed',
      theme: 'light',
      mcpServers: { local: { command: 'node' } },
      orchestrator: {
        enabled: true,
        plannerModel: 'Gemini 4 Carbon',
        executorModel: 'Claude Sonnet 5.5',
        executorEffort: 'medium',
        customFlag: 'keep-me'
      }
    })
  })

  it('refuses to overwrite malformed or non-object settings.json and leaves original content untouched', async () => {
    const home = tempDir('agy-orch-bad-')
    for (const raw of ['{broken-json', '["not-an-object"]']) {
      const file = writeSettings(home, raw)
      const snapshot = await readAntigravityOrchestratorSettings(home)
      expect(snapshot.exists).toBe(true)
      expect(snapshot.malformed).toBe(true)
      expect(snapshot.orchestrator).toEqual({})

      await expect(
        updateAntigravityOrchestratorSettings(home, {
          enabled: true,
          plannerModel: 'Gemini 4 Neon'
        })
      ).rejects.toThrow()
      expect(readFileSync(file, 'utf8')).toBe(raw)
    }
  })

  it('refuses to overwrite non-plain-object orchestrator nodes and reports malformed', async () => {
    const home = tempDir('agy-orch-bad-node-')
    for (const raw of [
      '{"theme":"light","orchestrator":["unexpected-array"]}',
      '{"theme":"light","orchestrator":"unexpected-string"}',
      '{"theme":"light","orchestrator":null}'
    ]) {
      const file = writeSettings(home, raw)
      const snapshot = await readAntigravityOrchestratorSettings(home)
      expect(snapshot.exists).toBe(true)
      expect(snapshot.malformed).toBe(true)
      expect(snapshot.orchestrator).toEqual({})

      await expect(
        updateAntigravityOrchestratorSettings(home, {
          executorEffort: 'high'
        })
      ).rejects.toThrow(/orchestrator/)
      expect(readFileSync(file, 'utf8')).toBe(raw)
    }
  })

  it('serializes concurrent sparse updates to the same settings.json without dropping fields', async () => {
    const home = tempDir('agy-orch-concurrent-')
    writeSettings(
      home,
      JSON.stringify({
        toolPermission: 'always-proceed',
        orchestrator: {
          customKeep: true
        }
      })
    )

    await Promise.all([
      updateAntigravityOrchestratorSettings(home, { plannerModel: 'Gemini 4 Carbon' }),
      updateAntigravityOrchestratorSettings(home, { executorEffort: 'high' }),
      updateAntigravityOrchestratorSettings(home, { enabled: true }),
      updateAntigravityOrchestratorSettings(home, { executorModel: 'Claude Sonnet 5.5' })
    ])

    const onDisk = JSON.parse(readFileSync(antigravityCliSettingsPath(home), 'utf8'))
    expect(onDisk).toEqual({
      toolPermission: 'always-proceed',
      orchestrator: {
        customKeep: true,
        plannerModel: 'Gemini 4 Carbon',
        executorEffort: 'high',
        enabled: true,
        executorModel: 'Claude Sonnet 5.5'
      }
    })
  })

  it('avoids disk writes for no-op patches and deletes only explicitly null-reset keys', async () => {
    const cleanHome = tempDir('agy-orch-noop-clean-')
    const noopClean = await updateAntigravityOrchestratorSettings(cleanHome, {
      plannerModel: null
    })
    expect(noopClean.exists).toBe(false)
    expect(noopClean.orchestrator).toEqual({})

    const home = tempDir('agy-orch-reset-')
    const initialBody = `${JSON.stringify(
      {
        toolPermission: 'always-proceed',
        orchestrator: {
          enabled: true,
          plannerModel: 'gemini-helium',
          plannerEffort: 'xhigh',
          customKeep: 'untouched'
        }
      },
      null,
      2
    )}\n`
    const file = writeSettings(home, initialBody)

    // Same-value write leaves file untouched
    const sameRes = await updateAntigravityOrchestratorSettings(home, {
      plannerModel: 'gemini-helium'
    })
    expect(sameRes.orchestrator.plannerModel).toBe('gemini-helium')
    expect(readFileSync(file, 'utf8')).toBe(initialBody)

    // Explicit null deletes only plannerEffort while preserving every other key
    const resetRes = await updateAntigravityOrchestratorSettings(home, {
      plannerEffort: null
    })
    expect(resetRes.orchestrator).toEqual({
      enabled: true,
      plannerModel: 'gemini-helium'
    })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      toolPermission: 'always-proceed',
      orchestrator: {
        enabled: true,
        plannerModel: 'gemini-helium',
        customKeep: 'untouched'
      }
    })
  })

  it('detects external concurrent edits on the same field without overwriting while merging disjoint fields', async () => {
    const home = tempDir('agy-orch-conflict-')
    writeSettings(
      home,
      JSON.stringify({
        theme: 'light',
        orchestrator: {
          plannerModel: 'gemini-4-neon',
          executorModel: 'gemini-4-hydrogen'
        }
      })
    )
    const baseSnapshot = await readAntigravityOrchestratorSettings(home)

    // External tool updates executorModel on disk while modal is open
    writeSettings(
      home,
      JSON.stringify({
        theme: 'light',
        orchestrator: {
          plannerModel: 'gemini-4-neon',
          executorModel: 'claude-sonnet-5-5'
        }
      })
    )

    // Disjoint edit on plannerModel merges cleanly without losing external executorModel
    const merged = await updateAntigravityOrchestratorSettings(
      home,
      { plannerModel: 'gemini-helium' },
      { base: baseSnapshot.orchestrator }
    )
    expect(merged.conflicts).toBeUndefined()
    expect(merged.orchestrator).toEqual({
      plannerModel: 'gemini-helium',
      executorModel: 'claude-sonnet-5-5'
    })

    // Conflicting edit on executorModel rejects and preserves disk value
    const conflict = await updateAntigravityOrchestratorSettings(
      home,
      { executorModel: 'gemini-4-carbon' },
      { base: baseSnapshot.orchestrator }
    )
    expect(conflict.conflicts).toEqual([
      {
        field: 'executorModel',
        baseValue: 'gemini-4-hydrogen',
        diskValue: 'claude-sonnet-5-5',
        attemptedValue: 'gemini-4-carbon'
      }
    ])
    expect(JSON.parse(readFileSync(antigravityCliSettingsPath(home), 'utf8')).orchestrator).toEqual(
      {
        plannerModel: 'gemini-helium',
        executorModel: 'claude-sonnet-5-5'
      }
    )

    // Explicit force override succeeds
    const forced = await updateAntigravityOrchestratorSettings(
      home,
      { executorModel: 'gemini-4-carbon' },
      { base: baseSnapshot.orchestrator, force: true }
    )
    expect(forced.conflicts).toBeUndefined()
    expect(forced.orchestrator.executorModel).toBe('gemini-4-carbon')
  })
})
