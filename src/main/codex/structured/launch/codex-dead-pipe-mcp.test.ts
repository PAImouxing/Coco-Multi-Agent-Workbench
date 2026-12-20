import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  clearCodexDeadPipeMcpCache,
  codexDeadPipeMcpOffArgs,
  invalidateCodexDeadPipeMcpCache,
  parseCodexMcpNamedPipesFromToml
} from './codex-dead-pipe-mcp'

describe('codex-dead-pipe-mcp', () => {
  let root: string

  beforeEach(() => {
    clearCodexDeadPipeMcpCache()
    root = mkdtempSync(join(tmpdir(), 'coco-codex-dead-pipe-'))
  })

  afterEach(() => {
    clearCodexDeadPipeMcpCache()
    rmSync(root, { recursive: true, force: true })
  })

  it('parses single-quoted, double-quoted, and inline named-pipe declarations without mutating config', () => {
    const toml = [
      '[mcp_servers.node_repl]',
      'command = "node"',
      'startup_timeout_sec = 120',
      '',
      '[mcp_servers.node_repl.env]',
      "SKY_CUA_NATIVE_PIPE_DIRECTORY = '\\\\.\\pipe\\codex-computer-use-1234'",
      '',
      '[mcp_servers."my.custom.pipe"]',
      'args = ["--pipe", "\\\\\\\\.\\\\pipe\\\\custom-bridge-99"]',
      '',
      '[mcp_servers.already_off]',
      'enabled = false',
      '[mcp_servers.already_off.env]',
      "PIPE = '\\\\.\\pipe\\offline-ignored'",
      '',
      '[mcp_servers.multi_pipe]',
      'args = ["//./pipe/dead-a", "//./pipe/live-b"]',
      '',
      '[mcp_servers.normal_http]',
      'url = "https://example.com/mcp"'
    ].join('\n')

    const parsed = parseCodexMcpNamedPipesFromToml(toml)
    expect(parsed.get('node_repl')).toEqual({
      explicitlyDisabled: false,
      pipeNames: ['codex-computer-use-1234']
    })
    expect(parsed.get('my.custom.pipe')).toEqual({
      explicitlyDisabled: false,
      pipeNames: ['custom-bridge-99']
    })
    expect(parsed.get('already_off')).toEqual({
      explicitlyDisabled: true,
      pipeNames: ['offline-ignored']
    })
    expect(parsed.get('multi_pipe')).toEqual({
      explicitlyDisabled: false,
      pipeNames: ['dead-a', 'live-b']
    })
    expect(parsed.has('normal_http')).toBe(false)
  })

  it('isolates only offline named-pipe MCP servers on win32, allows live pipes, and never mutates config.toml', async () => {
    const configPath = join(root, 'config.toml')
    const originalToml = [
      '[mcp_servers.node_repl]',
      'command = "node"',
      'startup_timeout_sec = 120',
      '[mcp_servers.node_repl.env]',
      "SKY_CUA_NATIVE_PIPE_DIRECTORY = '\\\\.\\pipe\\codex-computer-use-dead'",
      '',
      '[mcp_servers."my.pipe.srv"]',
      'args = ["--pipe", "//./pipe/other-dead-pipe"]',
      '',
      '[mcp_servers.disabled_pipe]',
      'enabled = false',
      '[mcp_servers.disabled_pipe.env]',
      "PIPE = '\\\\.\\pipe\\also-dead'",
      '',
      '[mcp_servers.mixed_pipe]',
      'args = ["//./pipe/dead-one", "//./pipe/live-one"]'
    ].join('\n')
    writeFileSync(configPath, originalToml, 'utf8')

    // Dead pipes are disabled per-process; mixed server with at least one live pipe stays enabled;
    // already-disabled server is skipped cleanly.
    const argsWhenDead = await codexDeadPipeMcpOffArgs(root, {
      platform: 'win32',
      isPipeAvailable: (name) => name.toLowerCase() === 'live-one'
    })
    expect(argsWhenDead).toEqual([
      '-c',
      'mcp_servers.node_repl.enabled=false',
      '-c',
      'mcp_servers."my.pipe.srv".enabled=false'
    ])

    // Once official desktop pipe is live, node_repl MUST NOT be blocked by name.
    const argsWhenDesktopLive = await codexDeadPipeMcpOffArgs(root, {
      platform: 'win32',
      isPipeAvailable: (name) =>
        name.toLowerCase() === 'codex-computer-use-dead' || name.toLowerCase() === 'live-one'
    })
    expect(argsWhenDesktopLive).toEqual(['-c', 'mcp_servers."my.pipe.srv".enabled=false'])

    // Non-Windows platforms never emit Windows named-pipe overrides.
    expect(
      await codexDeadPipeMcpOffArgs(root, {
        platform: 'darwin',
        isPipeAvailable: () => false
      })
    ).toEqual([])

    // Guarantee user config.toml is strictly untouched.
    expect(readFileSync(configPath, 'utf8')).toBe(originalToml)
  })

  it('returns empty overrides cleanly when config.toml is missing or malformed (clean Windows)', async () => {
    expect(
      await codexDeadPipeMcpOffArgs(root, {
        platform: 'win32',
        isPipeAvailable: () => false
      })
    ).toEqual([])

    writeFileSync(join(root, 'config.toml'), '[[[broken = == toml\n"unterminated', 'utf8')
    clearCodexDeadPipeMcpCache()
    expect(
      await codexDeadPipeMcpOffArgs(root, {
        platform: 'win32',
        isPipeAvailable: () => false
      })
    ).toEqual([])
  })

  it('ignores commented-out pipes inside multiline arrays and trailing comments while still parsing real multiline strings', async () => {
    const toml = [
      '[mcp_servers.healthy_multiline]',
      'command = "node"',
      'args = [',
      '  # "\\\\\\\\.\\\\pipe\\\\legacy-commented-pipe"',
      '  "--port", # //./pipe/trailing-comment-pipe',
      '  "8080"',
      ']',
      '',
      '[mcp_servers.multiline_triple_quote]',
      'args = ["""',
      '  //./pipe/real-triple-pipe',
      '"""]'
    ].join('\n')

    const parsed = parseCodexMcpNamedPipesFromToml(toml)
    expect(parsed.has('healthy_multiline')).toBe(false)
    expect(parsed.get('multiline_triple_quote')).toEqual({
      explicitlyDisabled: false,
      pipeNames: ['real-triple-pipe']
    })

    const configPath = join(root, 'config.toml')
    writeFileSync(configPath, toml, 'utf8')
    expect(
      await codexDeadPipeMcpOffArgs(root, {
        platform: 'win32',
        isPipeAvailable: () => false
      })
    ).toEqual(['-c', 'mcp_servers.multiline_triple_quote.enabled=false'])

    // Invalidation hook resets active-pipe cache without throwing.
    invalidateCodexDeadPipeMcpCache()
  })
})
