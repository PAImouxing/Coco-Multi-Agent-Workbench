import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ResolvedCustomApiToken } from '../../shared/api-tokens/custom-api-tokens'
import {
  resolveSafeSandboxPath,
  runPipelineApiTokenStep,
  type PipelineFetchImpl
} from './pipeline-api-executor'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coco-api-exec-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

const baseToken: ResolvedCustomApiToken = {
  id: 'tok-1',
  name: 'DeepSeek',
  provider: 'openai-compatible',
  baseUrl: 'https://api.example.test/v1',
  apiKey: 'sk-super-secret-value-1234',
  defaultModel: 'deepseek-chat',
  models: ['deepseek-chat'],
  enabled: true,
  updatedAt: 1
}

describe('pipeline-api-executor', () => {
  it('blocks path traversal attempts outside the isolated sandbox root', () => {
    const dir = makeTempDir()
    expect(() => resolveSafeSandboxPath(dir, '../escape.txt')).toThrow(/路径越界/)
    expect(() => resolveSafeSandboxPath(dir, 'sub/../../escape.txt')).toThrow(/路径越界/)
  })

  it('executes workspace-write edits via OpenAI-compatible tool calling inside sandbox', async () => {
    const dir = makeTempDir()
    writeFileSync(join(dir, 'app.ts'), 'export const version = 1\n', 'utf8')

    let turn = 0
    const mockFetch: PipelineFetchImpl = async () => {
      turn += 1
      if (turn === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 'c1',
                      function: {
                        name: 'edit_file',
                        arguments: JSON.stringify({
                          path: 'app.ts',
                          target: 'version = 1',
                          replacement: 'version = 2'
                        })
                      }
                    }
                  ]
                }
              }
            ]
          }),
          { status: 200 }
        )
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '已完成修改，将 version 升级至 2。' } }]
        }),
        { status: 200 }
      )
    }

    const result = await runPipelineApiTokenStep({
      token: baseToken,
      permission: 'workspace-write',
      workDir: dir,
      prompt: '把 version 改为 2',
      timeoutSec: 30,
      fetchImpl: mockFetch
    })

    expect(result.ok).toBe(true)
    expect(result.toolRoundsUsed).toBe(1)
    expect(readFileSync(join(dir, 'app.ts'), 'utf8')).toBe('export const version = 2\n')
  })

  it('circuit-breaks when tool calls exceed maxToolRounds and redacts apiKey in error output', async () => {
    const dir = makeTempDir()
    const infiniteToolFetch: PipelineFetchImpl = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '',
                tool_calls: [
                  {
                    id: 'loop',
                    function: { name: 'list_dir', arguments: JSON.stringify({ path: '.' }) }
                  }
                ]
              }
            }
          ]
        }),
        { status: 200 }
      )

    const looped = await runPipelineApiTokenStep({
      token: baseToken,
      permission: 'read-only',
      workDir: dir,
      prompt: '查看目录',
      timeoutSec: 30,
      maxToolRounds: 2,
      fetchImpl: infiniteToolFetch
    })
    expect(looped.ok).toBe(false)
    expect(looped.errorMessage).toContain('硬上限')

    const leakyAuthFetch: PipelineFetchImpl = async () =>
      new Response(`invalid key: ${baseToken.apiKey}`, { status: 401 })

    const failed = await runPipelineApiTokenStep({
      token: baseToken,
      permission: 'read-only',
      workDir: dir,
      prompt: 'hi',
      timeoutSec: 30,
      fetchImpl: leakyAuthFetch
    })
    expect(failed.ok).toBe(false)
    expect(failed.failureClass).toBe('auth_blocked')
    expect(failed.logTail).not.toContain(baseToken.apiKey)
    expect(failed.logTail).toContain('[REDACTED_API_KEY]')
  })

  it('supports Anthropic and Google Gemini official protocols', async () => {
    const dir = makeTempDir()

    const anthropicRes = await runPipelineApiTokenStep({
      token: { ...baseToken, provider: 'anthropic', baseUrl: 'https://api.anthropic.com' },
      permission: 'read-only',
      workDir: dir,
      prompt: 'review',
      timeoutSec: 30,
      fetchImpl: async () =>
        new Response(JSON.stringify({ content: [{ type: 'text', text: 'Anthropic 审查报告' }] }), {
          status: 200
        })
    })
    expect(anthropicRes.ok).toBe(true)
    expect(anthropicRes.outputText).toBe('Anthropic 审查报告')

    const geminiRes = await runPipelineApiTokenStep({
      token: {
        ...baseToken,
        provider: 'google',
        baseUrl: 'https://generativelanguage.googleapis.com',
        defaultModel: 'gemini-2.5-pro'
      },
      permission: 'read-only',
      workDir: dir,
      prompt: 'review',
      timeoutSec: 30,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Gemini 审查报告' }] } }]
          }),
          { status: 200 }
        )
    })
    expect(geminiRes.ok).toBe(true)
    expect(geminiRes.outputText).toBe('Gemini 审查报告')
  })
})
