import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createOutputSink } from '@orca/process-host/bounded-output-sink'
import { spawnSourceControlAgent } from '../text-generation/execution/source-control-agent-launch'
import { killSourceControlAgentProcess } from '../text-generation/execution/source-control-agent-termination'
import { decodeWindowsShellOutput } from '../windows/windows-shell-output-decoding'
import {
  formatCliAuthBlockedMessage,
  isAuthBlockedErrorText,
  sanitizePipelineChildEnv
} from './pipeline-cli-guardrails'
import type {
  PipelineFailureClass,
  PipelineStepPermission
} from '../../shared/pipelines/pipeline-types'

const MAX_CLI_OUTPUT_CHARS = 128_000
const MAX_CLI_OUTPUT_BYTES = MAX_CLI_OUTPUT_CHARS * 4

export type PipelineCliExecutionResult = {
  ok: boolean
  outputText: string
  logTail: string
  exitCode: number | null
  durationMs: number
  failureClass: PipelineFailureClass | null
  errorMessage: string | null
}

function buildHeadlessCliInvocation(params: {
  cliId: string
  cliCommand: string
  permission: PipelineStepPermission
  cwd: string
  promptFilePath: string
}): { binary: string; args: string[]; feedPromptViaStdin: boolean } {
  const isReadOnly = params.permission === 'read-only'
  const tokens = params.cliCommand.trim().split(/\s+/).filter(Boolean)
  const binary = tokens[0] ?? params.cliCommand.trim()
  const extraPrefix = tokens.slice(1)

  if (params.cliId === 'claude') {
    return {
      binary,
      args: [
        ...extraPrefix,
        '-p',
        '--output-format',
        'text',
        '--permission-mode',
        isReadOnly ? 'plan' : 'acceptEdits',
        '--max-turns',
        '8'
      ],
      feedPromptViaStdin: true
    }
  }

  if (params.cliId === 'codex') {
    return {
      binary,
      args: [
        ...extraPrefix,
        'exec',
        '--ephemeral',
        '--skip-git-repo-check',
        '-s',
        isReadOnly ? 'read-only' : 'workspace-write',
        '-C',
        params.cwd,
        '-'
      ],
      feedPromptViaStdin: true
    }
  }

  if (params.cliId === 'gemini') {
    return {
      binary,
      args: [...extraPrefix, '-p', `请阅读并严格执行指令文件：${params.promptFilePath}`],
      feedPromptViaStdin: true
    }
  }

  if (params.cliId === 'antigravity') {
    return {
      binary,
      args: [
        ...extraPrefix,
        '-p',
        `请阅读并严格执行指令文件：${params.promptFilePath}`,
        '--output-format',
        'text'
      ],
      feedPromptViaStdin: false
    }
  }

  if (params.cliId === 'opencode') {
    return {
      binary,
      args: [...extraPrefix, 'run', `请阅读并严格执行指令文件：${params.promptFilePath}`],
      feedPromptViaStdin: true
    }
  }

  if (params.cliId === 'aider') {
    return {
      binary,
      args: [
        ...extraPrefix,
        '--yes-always',
        '--no-auto-commits',
        '--message-file',
        params.promptFilePath
      ],
      feedPromptViaStdin: false
    }
  }

  // 通用自定义 CLI：通过 stdin 传长 Prompt，避免 Windows 8191 字符命令行限制
  return {
    binary,
    args: extraPrefix,
    feedPromptViaStdin: true
  }
}

function decodeBounded(sink: ReturnType<typeof createOutputSink>): string {
  const bytes = sink.buffer()
  let start = 0
  while (sink.truncated() && start < 3 && (bytes[start] & 0xc0) === 0x80) {
    start += 1
  }
  const text = decodeWindowsShellOutput(bytes.subarray(start))
  return text.length > MAX_CLI_OUTPUT_CHARS ? text.slice(-MAX_CLI_OUTPUT_CHARS) : text
}

export async function runPipelineCliStep(params: {
  cliId: string
  cliCommand: string
  permission: PipelineStepPermission
  cwd: string
  artifactsDir: string
  stepId: string
  prompt: string
  timeoutSec: number
  signal?: AbortSignal
  env?: NodeJS.ProcessEnv
}): Promise<PipelineCliExecutionResult> {
  const startedAt = Date.now()
  // 长 Prompt 异步落盘到独立文件，规避 Windows 8191 字符命令行上限与引号转义问题
  const promptFilePath = join(params.artifactsDir, `.prompt-${params.stepId}.txt`)
  await writeFile(promptFilePath, params.prompt, 'utf8')

  const invocation = buildHeadlessCliInvocation({
    cliId: params.cliId,
    cliCommand: params.cliCommand,
    permission: params.permission,
    cwd: params.cwd,
    promptFilePath
  })

  const stdoutSink = createOutputSink(MAX_CLI_OUTPUT_BYTES, 'tail')
  const stderrSink = createOutputSink(MAX_CLI_OUTPUT_BYTES, 'tail')

  return await new Promise<PipelineCliExecutionResult>((resolve) => {
    let settled = false
    let timedOut = false
    let cancelled = false

    const child = spawnSourceControlAgent({
      binary: invocation.binary,
      args: invocation.args,
      cwd: params.cwd,
      useCwdForNative: true,
      stdinMode: invocation.feedPromptViaStdin ? 'pipe' : 'ignore',
      env: sanitizePipelineChildEnv(process.env, params.env)
    })

    if (invocation.feedPromptViaStdin && child.stdin) {
      child.stdin.on('error', () => {})
      child.stdin.end(`${params.prompt}\n`, 'utf8')
    }

    child.stdout?.on('data', stdoutSink.write)
    child.stderr?.on('data', stderrSink.write)

    const timer = setTimeout(
      () => {
        timedOut = true
        void killSourceControlAgentProcess(child)
      },
      Math.max(10, params.timeoutSec) * 1000
    )

    const onAbort = (): void => {
      cancelled = true
      void killSourceControlAgentProcess(child)
    }
    if (params.signal) {
      if (params.signal.aborted) {
        onAbort()
      } else {
        params.signal.addEventListener('abort', onAbort, { once: true })
      }
    }

    const finalize = (exitCode: number | null, spawnError: NodeJS.ErrnoException | null): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      params.signal?.removeEventListener('abort', onAbort)
      const stdout = decodeBounded(stdoutSink).trim()
      const stderr = decodeBounded(stderrSink).trim()
      const combinedTail = [stdout, stderr].filter(Boolean).join('\n').slice(-12_000)
      const durationMs = Math.max(0, Date.now() - startedAt)

      if (cancelled) {
        resolve({
          ok: false,
          outputText: stdout,
          logTail: combinedTail,
          exitCode,
          durationMs,
          failureClass: 'cancelled',
          errorMessage: '步骤已被手动停止并强杀子进程树。'
        })
        return
      }
      if (timedOut) {
        resolve({
          ok: false,
          outputText: stdout,
          logTail: combinedTail,
          exitCode,
          durationMs,
          failureClass: 'timeout',
          errorMessage: `CLI 步骤执行超过 ${params.timeoutSec} 秒已超时强杀。`
        })
        return
      }
      if (spawnError) {
        const missing = spawnError.code === 'ENOENT'
        resolve({
          ok: false,
          outputText: stdout,
          logTail: combinedTail,
          exitCode: null,
          durationMs,
          failureClass: missing ? 'cli_missing' : 'agent_error',
          errorMessage: missing
            ? `未在当前电脑找到可执行命令「${invocation.binary}」，请在步骤中切换至已安装的 CLI 或自定义 API 令牌模型。`
            : `启动本机 CLI 失败：${spawnError.message}`
        })
        return
      }
      if (exitCode !== 0) {
        const authLikely = isAuthBlockedErrorText(combinedTail)
        resolve({
          ok: false,
          outputText: stdout,
          logTail: combinedTail,
          exitCode,
          durationMs,
          failureClass: authLikely ? 'auth_blocked' : 'agent_error',
          errorMessage: authLikely
            ? formatCliAuthBlockedMessage(params.cliId, `退出码 ${exitCode}`)
            : `本机 CLI 执行失败（退出码 ${exitCode}）。`
        })
        return
      }

      resolve({
        ok: true,
        outputText: stdout || stderr || 'CLI 执行完成（无文本输出）。',
        logTail: combinedTail,
        exitCode: 0,
        durationMs,
        failureClass: null,
        errorMessage: null
      })
    }

    child.on('error', (err) => finalize(null, err as NodeJS.ErrnoException))
    child.on('close', (code) => finalize(code, null))
  })
}
