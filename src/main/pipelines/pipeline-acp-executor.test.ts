import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runPipelineAcpStep } from './pipeline-acp-executor'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function writeMockAcpServer(
  dir: string,
  mode: 'happy' | 'readonly-write-attempt' | 'auth-fail' | 'hang'
): string {
  const scriptPath = join(dir, `mock-acp-${mode}.cjs`)
  const body = `
const readline = require('node:readline');
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const send = (obj) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\\n');
let pendingPromptId = null;

rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    if ('${mode}' === 'auth-fail') {
      send({ id: msg.id, error: { code: -32000, message: 'not logged in' } });
      return;
    }
    send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
    return;
  }
  if (msg.method === 'session/new') {
    send({ id: msg.id, result: { sessionId: 'sess-mock-1' } });
    return;
  }
  if (msg.method === 'session/prompt') {
    if ('${mode}' === 'hang') {
      return;
    }
    pendingPromptId = msg.id;
    const text = msg.params.prompt[0].text;
    if ('${mode}' === 'readonly-write-attempt') {
      send({
        id: 99,
        method: 'session/request_permission',
        params: {
          toolCall: { kind: 'edit', title: 'write_file src/hack.ts' },
          options: [{ kind: 'allow_once', optionId: 'opt-allow' }]
        }
      });
      return;
    }
    send({
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'ACP-OK:' } } }
    });
    send({
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: text + '|env=' + (process.env.COCO_PIPELINE_ACTIVE || '') + '|parent=' + (process.env.CLAUDECODE || 'clean') } } }
    });
    send({ id: msg.id, result: { stopReason: 'end_turn' } });
    return;
  }
  if (msg.id === 99 && msg.result && pendingPromptId !== null) {
    const outcome = msg.result.outcome && msg.result.outcome.outcome;
    send({
      method: 'session/update',
      params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'PERM:' + outcome } } }
    });
    send({ id: pendingPromptId, result: { stopReason: 'end_turn' } });
  }
});
`
  writeFileSync(scriptPath, body, 'utf8')
  return scriptPath
}

describe('pipeline-acp-executor', () => {
  it('completes initialize -> session/new -> session/prompt over real stdio and sanitizes env', async () => {
    const dir = makeTempDir('coco-acp-happy-')
    const script = writeMockAcpServer(dir, 'happy')

    const res = await runPipelineAcpStep({
      cliId: 'qwen-code',
      cliCommand: process.execPath,
      acpArgs: [script],
      permission: 'workspace-write',
      cwd: dir,
      prompt: 'hello-acp',
      timeoutSec: 15,
      env: { CLAUDECODE: undefined }
    })

    expect(res.ok).toBe(true)
    expect(res.outputText).toBe('ACP-OK:hello-acp|env=1|parent=clean')
    expect(res.failureClass).toBeNull()
  })

  it('cancels write permission requests automatically during read-only steps', async () => {
    const dir = makeTempDir('coco-acp-ro-')
    const script = writeMockAcpServer(dir, 'readonly-write-attempt')

    const res = await runPipelineAcpStep({
      cliId: 'kimi',
      cliCommand: process.execPath,
      acpArgs: [script],
      permission: 'read-only',
      cwd: dir,
      prompt: 'audit only',
      timeoutSec: 15
    })

    expect(res.ok).toBe(true)
    expect(res.outputText).toBe('PERM:cancelled')
    expect(res.logTail).toContain('只读拦截')
  })

  it('maps JSON-RPC -32000 auth errors to auth_blocked with CLI login hint', async () => {
    const dir = makeTempDir('coco-acp-auth-')
    const script = writeMockAcpServer(dir, 'auth-fail')

    const res = await runPipelineAcpStep({
      cliId: 'kimi',
      cliCommand: process.execPath,
      acpArgs: [script],
      permission: 'read-only',
      cwd: dir,
      prompt: 'hello',
      timeoutSec: 15
    })

    expect(res.ok).toBe(false)
    expect(res.failureClass).toBe('auth_blocked')
    expect(res.errorMessage).toContain('kimi login')
  })

  it('aborts cleanly and terminates hanging ACP subprocess on AbortSignal', async () => {
    const dir = makeTempDir('coco-acp-abort-')
    const script = writeMockAcpServer(dir, 'hang')
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 200)

    const res = await runPipelineAcpStep({
      cliId: 'opencode',
      cliCommand: process.execPath,
      acpArgs: [script],
      permission: 'read-only',
      cwd: dir,
      prompt: 'wait forever',
      timeoutSec: 30,
      signal: controller.signal
    })

    expect(res.ok).toBe(false)
    expect(res.failureClass).toBe('cancelled')
  })
})
